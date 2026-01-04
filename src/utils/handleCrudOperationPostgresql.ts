import { prismaModelRegistry, PrismaModelName } from '../config/prismaModelRegistry';
import { serializeBigInt } from './serializeBigInt';

export type PrismaCrudAction = 'create' | 'createMany' | 'findMany' | 'findUnique' | 'update' | 'updateMany' | 'delete' | 'deleteMany' | 'count';

interface PrismaCrudParams {
  where?: any;
  data?: any;
  select?: any;
  include?: any;
  take?: number;
  skip?: number;
  orderBy?: any;
}

export const handlePrismaCrud = async (modelName: PrismaModelName, action: PrismaCrudAction, params: PrismaCrudParams = {}): Promise<{ success: boolean; status: number; message: string; data: any }> => {
  const model = prismaModelRegistry[modelName];
  if (!model) {
    return { success: false, status: 400, message: `Model ${modelName} not found`, data: [] };
  }

  try {
    let result: any;
    switch (action) {
      case 'create':
        result = await model.create({ data: params.data });
        break;

      case 'createMany':
        result = await model.createMany({ data: params.data });
        break;

      case 'findMany':
        result = await model.findMany({
          where: params.where,
          select: params.select,
          ...(params.include && { include: params.include }),
          take: params.take,
          skip: params.skip,
          orderBy: params.orderBy,
        });
        break;

      case 'findUnique':
        result = await model.findUnique({
          where: params.where,
          ...(params.select && { select: params.select }),
          ...(params.include && { include: params.include }),
        });
        break;

      case 'update':
        result = await model.update({
          where: params.where,
          data: params.data,
        });
        break;

      case 'updateMany':
        result = await model.updateMany({
          where: params.where,
          data: params.data,
        });
        break;

      case 'delete':
        result = await model.delete({
          where: params.where,
        });
        break;

      case 'deleteMany':
        result = await model.deleteMany({
          where: params.where,
        });
        break;

      case 'count':
        result = await model.count({
          where: params.where,
        });
        break;

      default:
        return { success: false, status: 400, message: `Action ${action} not supported`, data: [] };
    }
    if (result === null || (Array.isArray(result) && result.length === 0)) {
      return { success: false, status: 404, message: 'No records found', data: [] };
    }

    return {
      success: true,
      status: 200,
      message: 'Operation successful',
      data: [serializeBigInt(result)],
    };
  } catch (error: any) {
    return {
      success: false,
      status: 500,
      message: error.message,
      data: [],
    };
  }
};
