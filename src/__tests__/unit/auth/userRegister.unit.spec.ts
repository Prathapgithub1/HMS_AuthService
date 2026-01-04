jest.mock("redis", () => ({
  createClient: jest.fn(() => ({
    connect: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    quit: jest.fn(),
    isOpen: true
  }))
}));

import request from "supertest";
import app from "../../../../src/app";
import * as crud from "../../../../src/utils/handleCrudOperationPostgresql";
import * as passwordUtils from "../../../../src/utils/passwordUtils";

jest.mock("../../../../src/utils/handleCrudOperationPostgresql");
jest.mock("../../../../src/utils/passwordUtils");

describe("UNIT | POST /userRegister", () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should register user successfully", async () => {
    (crud.handlePrismaCrud as jest.Mock).mockImplementation(
      async (_model, action) => {
        if (action === "findUnique") {
          return { success: true, data: [] };
        }
        if (action === "create") {
          return { success: true, data: [{ id: "1" }] };
        }
        return { success: false, data: [] };
      }
    );

    (passwordUtils.hashPassword as jest.Mock).mockResolvedValue("hashedPassword");

    const res = await request(app)
      .post("/userRegister")
      .send({
        params: {
          name: "Test",
          email: "test@mail.com",
          password: "123456",
          phoneNumber: 8309755673,
          role: "PATIENT",
          address: "Hyderabad"
        }
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it("should fail if user already exists", async () => {
    (crud.handlePrismaCrud as jest.Mock).mockResolvedValue({
      success: true,
      data: [{ id: "1" }]
    });

    const res = await request(app)
      .post("/userRegister")
      .send({
        params: { email: "test@mail.com" }
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("User already exists");
  });
});
