import express from "express";

import { register, login, logout, getMe } from "./auth.controller.js";

import { registerSchema, loginSchema } from "./auth.validation.js";

import { validate } from "../../middleware/validate.middleware.js";
import { protect } from "../../middleware/auth.middleware.js";

const router = express.Router();

router.post("/register", validate(registerSchema), register);

router.post("/login", validate(loginSchema), login);

router.post("/logout", logout);

router.get("/me", protect, getMe);

export default router;
