import dotenv from 'dotenv';
import app from './app';
import { connectDB } from './config/db';
dotenv.config();
import { connectDBPrisma } from '../src/config/postgreSql';
const PORT = process.env.PORT || 5000;

(async () => {
  try {
    await connectDB();
    await connectDBPrisma();
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (error) {
    console.error(
      'Failed to connect to the databases. Server not started.',
      error
    );
  }
})();
