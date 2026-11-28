import { Router } from "express"
import authRoutes from "./auth/auth.routes.js"
import areaRoutes from "./area/area.routes.js"
import taskRoutes from "./task/task.routes.js"
import stepRoutes from "./step/step.routes.js"
import entryRoutes from "./entry/entry.routes.js"
import lifeRoutes from "./life/life.routes.js"
import tasteRoutes from "./taste/taste.routes.js"
import numberRoutes from "./number/number.routes.js"
import weekRoutes from "./week/week.routes.js"
import decideRoutes from "./decide/decide.routes.js"
import firstrunRoutes from "./firstrun/firstrun.routes.js"
import habitRoutes from "./habit/habit.routes.js"
import goalRoutes from "./goal/goal.routes.js"
import projectRoutes from "./project/project.routes.js"
import identityRoutes from "./identity/identity.routes.js"
import vaultRoutes from "./vault/vault.routes.js"
import topicRoutes from "./topic/topic.routes.js"
import notebookRoutes from "./notebook/notebook.routes.js"
import resourceRoutes from "./resource/resource.routes.js"
import noteRoutes from "./note/note.routes.js"
import reviewRoutes from "./review/review.routes.js"
import calendarRoutes from "./calendar/calendar.routes.js"
import focusRoutes from "./focus/focus.routes.js"
import behaviorRoutes from "./behavior/behavior.routes.js"
import captureRoutes from "./capture/capture.routes.js"
import settingsRoutes from "./settings/settings.routes.js"
import decisionsRoutes from "./decisions/decisions.routes.js"
import graphRoutes from "./graph/graph.routes.js"
import linkRoutes from "./link/link.routes.js"
import documentRoutes from "./document/document.routes.js"
import onboardingRoutes from "./onboarding/onboarding.routes.js"
import assistantRoutes from "./assistant/assistant.routes.js"
import guideRoutes from "./guide/guide.routes.js"
import activityRoutes from "./activity/activity.routes.js"
import nowRoutes from "./now/now.routes.js"
import progressRoutes from "./progress/progress.routes.js"
import allyNoteRoutes, { searchRouter } from "./allynote/allynote.routes.js"
import adminRoutes from "./admin/admin.routes.js"
import goalPlanRoutes from "./goalplan/goalplan.routes.js"
import milestoneRoutes from "./milestone/milestone.routes.js"
import getKnowRoutes from "./getknow/getknow.routes.js"
import logRoutes from "./log/log.routes.js"
import seasonRoutes from "./season/season.routes.js"
import sleepRoutes from "./sleep/sleep.routes.js"
import weekPlanRoutes from "./weekplan/weekplan.routes.js"

const router = Router()

// Mount every module's routes here. app.ts never changes —
// only this file grows by one line as each module is added.
router.use("/auth", authRoutes)
router.use("/identity", identityRoutes)
router.use("/areas", areaRoutes)
router.use("/goals", goalRoutes)
router.use("/projects", projectRoutes)
router.use("/tasks", taskRoutes)
router.use("/steps", stepRoutes)
router.use("/entries", entryRoutes)
router.use("/life", lifeRoutes)
router.use("/tastes", tasteRoutes)
router.use("/numbers", numberRoutes)
router.use("/week", weekRoutes)
router.use("/decide", decideRoutes)
router.use("/firstrun", firstrunRoutes)
router.use("/habits", habitRoutes)
router.use("/vault", vaultRoutes)
router.use("/topics", topicRoutes)
router.use("/notebooks", notebookRoutes)
router.use("/resources", resourceRoutes)
router.use("/notes", noteRoutes)
router.use("/reviews", reviewRoutes)
router.use("/calendar", calendarRoutes)
router.use("/focus", focusRoutes)
router.use("/behavior", behaviorRoutes)
router.use("/captures", captureRoutes)
router.use("/settings", settingsRoutes)
router.use("/season", seasonRoutes)
router.use("/sleep", sleepRoutes)
router.use("/weekplan", weekPlanRoutes)
router.use("/decisions", decisionsRoutes)
router.use("/graph", graphRoutes)
router.use("/links", linkRoutes)
router.use("/documents", documentRoutes)
router.use("/onboarding", onboardingRoutes)
router.use("/assistant", assistantRoutes)
router.use("/guide", guideRoutes)
router.use("/admin", adminRoutes)
router.use("/goal-plan", goalPlanRoutes)
router.use("/milestones", milestoneRoutes)
router.use("/activity", activityRoutes)
router.use("/now", nowRoutes)
router.use("/know", getKnowRoutes)
router.use("/log", logRoutes)
router.use("/progress", progressRoutes)
router.use("/ally-notes", allyNoteRoutes)
router.use("/search", searchRouter)

export default router
