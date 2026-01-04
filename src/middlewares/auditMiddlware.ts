// export const auditMiddleware = (authUser: { id: string; name: string }) => {
//   return async (params: Prisma.MiddlewareParams, next: any) => {
//     if (!params.args?.data) {
//       return next(params);
//     }

//     if (params.action === "create") {
//       params.args.data.createdById ??= authUser.id;
//       params.args.data.createdBy ??= authUser.name;
//     }

//     if (params.action === "update" || params.action === "updateMany") {
//       delete params.args.data.createdById;
//       delete params.args.data.createdBy;

//       params.args.data.modifiedById = authUser.id;
//       params.args.data.modifiedBy = authUser.name;
//     }

//     return next(params);
//   };
// };
