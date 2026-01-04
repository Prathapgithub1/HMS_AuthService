import { Router, Request, Response } from 'express';
import { validateUser } from '../../utils/userValidation';
import { handlePrismaCrud } from '../../utils/handleCrudOperationPostgresql';
import { serializeBigInt } from '../../utils/serializeBigInt';
import { comparePassword, hashPassword } from '../../utils/passwordUtils';
import { generateJwtToken, verifyJwtToken, generateRefereshedToken, verifyRefreshedToken } from '../../middlewares/jwt';
import { authorizeRoles, ROLES } from '../../middlewares/authorizeRoles';
import redisClient from '../../config/redis';

const router = Router();

export const parseRoles = (roleParam?: string): ROLES[] => {
  if (!roleParam || typeof roleParam !== 'string') {
    return [];
  }

  const roles = roleParam.split(',').map(role => role.trim().toUpperCase()).filter(Boolean);

  const validRoles = new Set(Object.values(ROLES));

  return roles.filter((role): role is ROLES =>
    validRoles.has(role as ROLES)
  );
};
//public router for patient registration
router.post('/userRegister', async (req: Request, res: Response) => {
  try {
    if (Object.keys(req.body.params).length === 0) {
      return res.status(400).json({ success: false, status: 400, message: 'params are required', data: [] });
    }
    const { name, email, password, phoneNumber, address, role: roleParam } = req.body.params;
    const role = parseRoles(roleParam as string);
    await validateUser(req, res, async () => {});
    // check if user already exists
    let existingUser = await handlePrismaCrud('user', 'findUnique', { where: { "email": email } });
    if (existingUser.data.length > 0) {
      return res.status(400).json({ success: false, message: 'User already exists', status: 400, data: [] });
    }
    //hashed password
    const hashedPasswordResult = await hashPassword(password);
    if (!hashedPasswordResult.success) {
      return res.status(hashedPasswordResult.status).json(hashedPasswordResult);
    }
    const newUser = await handlePrismaCrud('user', 'create', { data: { name, email, password: hashedPasswordResult.data[0], roles: role, phoneNumber, address } });
    if (!newUser.success) {
      return res.status(400).json({ success: false, message: 'Error creating user', status: 400, data: [] });
    }
    return res.status(201).json({ success: true, message: 'User registered successfully', status: 201, data: serializeBigInt(newUser) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Internal Server Error', status: 500, data: [] });
  }
});

router.post('/userLogin-version1', async (req: Request, res: Response) => {
  try {
    if (Object.keys(req.body.params).length === 0) {
      return res.status(400).json({ success: false, status: 400, message: 'params are required', data: [] });
    }
    const { email, password } = req.body.params;
    const userResult = await handlePrismaCrud('user', 'findUnique', { where: { email: email } });
    if (!userResult.success || userResult.data.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found', status: 404, data: [] });
    }
    const hashedPassword = (userResult.data as any[])[0].password;
    let toValidateUser = await comparePassword(password, hashedPassword);
    if (!toValidateUser.success) {
      return res.status(toValidateUser.status).json(toValidateUser);
    }
    //generate jwt token
    const jwtPayload = {
      id: (userResult.data as any[])[0].id,
      email: (userResult.data as any[])[0].email,
      role: (userResult.data as any[])[0].role,
    };
    // Generate JWT Token
    const jwtToken = generateJwtToken(jwtPayload) as { token: { token: string } };
    if (!jwtToken) {
      return res.status(500).json({ success: false, status: 500, message: 'Failed to generate token', data: [] });
    }
    //refreshed token logic can be added here
    const refreshToken = generateRefereshedToken(jwtPayload) as { token: { token: string } };
    if (!refreshToken) {
      return res.status(500).json({ success: false, status: 500, message: 'Failed to generate refresh token', data: [] });
    }
    //refresh tokens are keep in reddis for fast opeations
    // Determine the correct token value safely

    if (!refreshToken.token) {
      return res.status(500).json({ success: false, status: 500, message: 'Refresh token is undefined', data: [] });
    }

    // Use the proper Redis key
    const redisKey = `refresh_token:${jwtPayload.id}`;
    await redisClient.set(redisKey, JSON.stringify(refreshToken), { EX: 7 * 24 * 60 * 60 });

    // Optionally, set cookie
    res.cookie('refresh_token', refreshToken.token, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
    return res.status(200).json({ success: true, status: 200, message: 'Token generated successfully', data: [{ token: jwtToken.token, userId: (userResult.data as any[])[0].id, userName: (userResult.data as any[])[0].name, role: (userResult.data as any[])[0].role, email: (userResult.data as any[])[0].email }] });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Internal Server Error', status: 500, data: [] });
  }
});

router.post('/userLogin', async (req: Request, res: Response) => {
  try {
    /* ---------- BASIC VALIDATION ---------- */
    if (!req.body.params || Object.keys(req.body.params).length === 0) {
      return res.status(400).json({ success: false, status: 400, message: 'params are required', data: [] });
    }

    const { email, password } = req.body.params;

    /* ---------- FETCH USER ---------- */
    const userResult = await handlePrismaCrud('user', 'findUnique', { where: { email } });

    if (!userResult.success || userResult.data.length === 0) {
      return res.status(401).json({ success: false, status: 401, message: 'Invalid email or password', data: [] });
    }

    const user = (userResult.data as any[])[0];

    /* ---------- ACCOUNT STATUS CHECK ---------- */
    if (user.isActive === false) {
      return res.status(403).json({ success: false, status: 403, message: 'Account is disabled', data: [] });
    }

    /* ---------- PASSWORD CHECK ---------- */
    const passwordCheck = await comparePassword(password, user.password);
    if (!passwordCheck.success) {
      return res.status(401).json({ success: false, status: 401, message: 'Invalid email or password', data: [] });
    }

    /* ---------- JWT PAYLOAD ---------- */
    const jwtPayload = {
      id: user.id,
      email: user.email,
      roles: user.roles, // 🔥 normalized for RBAC
    };

    /* ---------- GENERATE TOKENS ---------- */
    const accessTokenResp = generateJwtToken(jwtPayload) as any;
    const refreshTokenResp = generateRefereshedToken(jwtPayload) as any;

    if (!accessTokenResp?.token || !refreshTokenResp?.token) {
      return res.status(500).json({ success: false, status: 500, message: 'Token generation failed', data: [] });
    }

    const accessToken = accessTokenResp.token;
    const refreshToken = refreshTokenResp.token;

    /* ---------- REFRESH TOKEN ROTATION ---------- */
    const redisKey = `refresh_token:${user.id}`;

    // invalidate old refresh token (VERY IMPORTANT)
    await redisClient.del(redisKey);

    // store ONLY token string with correct TTL (seconds)
    await redisClient.set(
      redisKey,
      refreshToken,
      { EX: 7 * 24 * 60 * 60 } // 7 days
    );

    /* ---------- SET SECURE COOKIE ---------- */
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: true, // HTTPS ONLY
      sameSite: 'strict',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    /* ---------- RESPONSE ---------- */
    return res.status(200).json({ success: true, status: 200, message: 'Login successful', data: [{ token: accessToken, userId: user.id, userName: user.name, email: user.email, role: user.role }] });
  } catch (error) {
    return res.status(500).json({ success: false, status: 500, message: 'Internal Server Error', data: [] });
  }
});

//when jwt token expried then call the refreshToken
router.post('/refreshToken', async (req: Request, res: Response) => {
  try {
    const refreshToken = req.cookies.refresh_token;

    if (!refreshToken) {
      return res.status(401).json({ success: false, status: 401, message: 'Refresh token missing. Please login again.', data: [] });
    }

    /* ---------- VERIFY REFRESH TOKEN ---------- */
    let decoded: any;
    try {
      decoded = verifyRefreshedToken(refreshToken) as any;
    } catch {
      res.clearCookie('refresh_token', {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
      });
      return res.status(403).json({
        success: false,
        status: 403,
        message: 'Invalid or expired refresh token',
        data: [],
      });
    }

    const userId = decoded.id;

    /* ---------- VALIDATE AGAINST REDIS ---------- */
    const redisKey = `refresh_token:${userId}`;
    const storedToken = await redisClient.get(redisKey);

    if (!storedToken || storedToken !== refreshToken) {
      res.clearCookie('refresh_token', {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
      });
      return res.status(403).json({
        success: false,
        status: 403,
        message: 'Refresh token mismatch. Please login again.',
        data: [],
      });
    }

    /* ---------- ROTATE REFRESH TOKEN ---------- */
    await redisClient.del(redisKey);

    const jwtPayload = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
      roles: [decoded.role], // RBAC ready
    };

    const accessTokenResp = generateJwtToken(jwtPayload) as any;
    const newRefreshTokenResp = generateRefereshedToken(jwtPayload) as any;

    if (!accessTokenResp?.token || !newRefreshTokenResp?.token) {
      return res.status(500).json({
        success: false,
        status: 500,
        message: 'Token generation failed',
        data: [],
      });
    }

    const newAccessToken = accessTokenResp.token;
    const newRefreshToken = newRefreshTokenResp.token;

    /* ---------- STORE NEW REFRESH TOKEN ---------- */
    await redisClient.set(
      redisKey,
      newRefreshToken,
      { EX: 7 * 24 * 60 * 60 } // seconds (7 days)
    );

    /* ---------- SET COOKIE ---------- */
    res.cookie('refresh_token', newRefreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    /* ---------- RESPONSE ---------- */
    return res.status(200).json({
      success: true,
      status: 200,
      message: 'Token refreshed successfully',
      data: [
        {
          token: newAccessToken,
        },
      ],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      status: 500,
      message: 'Internal Server Error',
      data: [],
    });
  }
});

//logout api here
router.post('/logout', verifyJwtToken, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;

    if (user?.id) {
      const redisKey = `refresh_token:${user.id}`;
      await redisClient.del(redisKey); // 🔥 server-side revoke
    }

    res.clearCookie('refresh_token', {httpOnly: true,secure: true,sameSite: 'strict',path: '/',});

    return res.status(200).json({success: true,status: 200,message: 'Logged out successfully',data: []});
  } catch (error) {
    return res.status(500).json({success: false,status: 500,message: 'Internal Server Error',data: []});
  }
});

//admin can create docktor , nurse , staff and patient users
router.post('/admin/create-user', verifyJwtToken, authorizeRoles(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    if (Object.keys(req.body.params).length === 0) {
      return res.status(400).json({ success: false, status: 400, message: 'params are required', data: [] });
    }
    const {name,email,role,password,phoneNumber,address } = req.body.params;
    // validate role
    const allowdRoles=[ROLES.DOCTOR,ROLES.NURSE,ROLES.STAFF,ROLES.PATIENT];
    if(!allowdRoles.includes(role.toUpperCase())){
        return res.status(400).json({ success: false, status: 400, message: 'Invalid role provided', data: [] });
    }
    await validateUser(req, res, async () => {});
    // check if user already exists
    let existingUser = await handlePrismaCrud('user', 'findUnique', { where: { email: email } });
    if (existingUser.data.length > 0) {
      return res.status(400).json({ success: false, message: 'User already exists', status: 400, data: [] });
    }
     const hashedPasswordResult = await hashPassword(password);
    if (!hashedPasswordResult.success) {
      return res.status(hashedPasswordResult.status).json(hashedPasswordResult);
    }
    const roles = parseRoles(role as string);
    const newUser = await handlePrismaCrud('user', 'create', { data: { name, email, password: hashedPasswordResult.data[0], roles: roles, phoneNumber, address } });
    if (!newUser.success) {
      return res.status(400).json({ success: false, message: 'Error creating user', status: 400, data: [] });
    }
    // create audit log entry can be added here
    
    return res.status(201).json({ success: true, message: 'User created successfully', status: 201, data: serializeBigInt(newUser.data) });
  } catch (error) {
    return res.status(500).json({ success: false, status: 500, message: 'Internal Server Error', data: [] });
  }
});

export default router;
