import { Router, type IRouter } from "express";
import healthRouter from "./health";
import stemsRouter from "./stems";
import lyricsRouter from "./lyrics";
import hookScoreRouter from "./hookscore";
import songstatsRouter from "./songstats";

const router: IRouter = Router();

router.use(healthRouter);
router.use(stemsRouter);
router.use(lyricsRouter);
router.use(hookScoreRouter);
router.use(songstatsRouter);

export default router;
