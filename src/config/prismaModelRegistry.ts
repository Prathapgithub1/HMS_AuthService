import {prisma} from "./postgreSql";

export const prismaModelRegistry = {
  user: prisma.user
  // add more models here
};

export type PrismaModelName = keyof typeof prismaModelRegistry;
