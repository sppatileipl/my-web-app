import { PrismaClient, Prisma } from '@prisma/client';
export const prisma = new PrismaClient();
/** Either the root client or a transaction client. */
export type Db = Prisma.TransactionClient;
