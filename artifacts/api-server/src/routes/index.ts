import { Router, type IRouter } from "express";
import healthRouter from "./health";
import stemsRouter from "./stems";

const router: IRouter = Router();

router.use(healthRouter);
router.use(stemsRouter);

export default router;
