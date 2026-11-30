import { createUser } from "../controllers/user.controller.js";
import { loginUser, loginAdmin } from "../controllers/login.js";
import express from "express";
import rateLimit from "express-rate-limit";
import {body} from "express-validator";

const loginLimiter=rateLimit({
    windowMs:15*60*1000,
    max:5,
    message:`Too many login attempts from this IP, please try again after 15 minutes`
})

const validateRegister=[
    body('name').not().isEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').isLength({min:6}).withMessage('Password must be at least 6 characters long')
]
const validateLogin=[
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').not().isEmpty().withMessage('Password is required')
]

const router=express.Router()

router.post('/create',validateRegister,createUser)
router.post('/login',loginLimiter,validateLogin,loginUser)
router.post('/admin/login',loginLimiter,validateLogin,loginAdmin)

export default router