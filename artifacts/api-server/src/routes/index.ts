import { Router, type IRouter } from "express";
import healthRouter from "./health";
import stemsRouter from "./stems";
import lyricsRouter from "./lyrics";
import hookScoreRouter from "./hookscore";
import songstatsRouter from "./songstats";
import cyaniteRouter from "./cyanite";
import referenceRouter from "./reference";

const router: IRouter = Router();

router.use(healthRouter);
router.use(stemsRouter);
router.use(lyricsRouter);
router.use(hookScoreRouter);
router.use(songstatsRouter);
router.use(cyaniteRouter);
router.use(referenceRouter);

export default router;
