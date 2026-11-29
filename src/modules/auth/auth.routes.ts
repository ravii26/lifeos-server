import { Router } from "express"
import type { Request, Response } from "express"
import prisma from "../../lib/prisma.js"
import { sendSuccess } from "../../shared/utils/response.util.js"
import { ValidationError } from "../../shared/utils/errors.util.js"
import { registerController, loginController, meController, statsController, exportController, deleteAccountController, guestController, claimController } from "./auth.controller.js"
import { validate } from "../../shared/middleware/validate.middleware.js"
import { authenticate } from "../../shared/middleware/auth.middleware.js"
import { registerSchema, loginSchema, guestSchema, claimSchema } from "./auth.schema.js"

const router = Router()

// Public
router.post("/register", validate(registerSchema), registerController)
router.post("/login", validate(loginSchema), loginController)
// First run: start as a guest; save the account at the end.
router.post("/guest", validate(guestSchema), guestController)

// Protected
router.get("/me", authenticate, meController)
router.get("/stats", authenticate, statsController)
// Your data: download all of it, or delete the account (body {"confirm":"DELETE"}).
router.get("/export", authenticate, exportController)
router.delete("/account", authenticate, deleteAccountController)
router.post("/claim", authenticate, validate(claimSchema), claimController)

// PUT /auth/timezone { timezone }: the phone moved to another time zone (TC8); the day follows local time.
router.put("/timezone", authenticate, async (req: Request, res: Response) => {
  const tz = typeof req.body?.timezone === "string" ? req.body.timezone.trim() : ""
  let ok = false
  try {
    ok = tz.length > 0 && tz.length <= 64 && !!new Intl.DateTimeFormat("en-US", { timeZone: tz })
  } catch {
    ok = false
  }
  if (!ok) throw new ValidationError("That isn't a time zone.")
  await prisma.user.update({ where: { id: req.user!.id }, data: { timezone: tz } })
  sendSuccess(res, "Time zone", { timezone: tz })
})

export default router
