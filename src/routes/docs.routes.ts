import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "../config/openapi";

export const docsRoutes = Router();

docsRoutes.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
