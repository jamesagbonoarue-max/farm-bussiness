import { createUser,getAlluser,getUserById,deleteUser } from "../controllers/user.controller.js";
import { loginUser, loginAdmin } from "../controllers/login.js";
import { requestPasswordReset, resetPassword } from "../controllers/passwordReset.js";
import express from "express";
import rateLimit from "express-rate-limit";
import {body,validationResult} from "express-validator";
import { admin, protectUser } from "../middlewares/authmiddleware.js";

const loginLimiter=rateLimit({
    windowMs:15*60*1000,
    max:5,
    message:{message:'Too many sign-in attempts. Please try again in 15 minutes.'}
})

const validateRegister=[
    body('name').trim().isLength({min:2}).withMessage('Name must be at least 2 characters long'),
    body('email').trim().isEmail().withMessage('Please provide a valid email'),
    body('password').isString().isLength({min:6}).withMessage('Password must be at least 6 characters long')
]
const validateLogin=[
    body('email').trim().isEmail().withMessage('Please provide a valid email'),
    body('password').isString().notEmpty().withMessage('Password is required')
]
const validateResetRequest=[
    body('email').isEmail().withMessage('Please provide a valid email')
]
const validateReset=[
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('code').matches(/^\d{6}$/).withMessage('Enter the six-digit code from your email'),
    body('password').isLength({min:6}).withMessage('Password must be at least 6 characters long')
]
const passwordResetRequestLimiter=rateLimit({
    windowMs:15*60*1000,
    max:5,
    message:{message:'Too many reset requests. Please try again in 15 minutes.'}
})
const passwordResetLimiter=rateLimit({
    windowMs:15*60*1000,
    max:10,
    message:{message:'Too many password reset attempts. Please try again later.'}
})
const rejectInvalidInput=(req,res,next)=>{
    const errors=validationResult(req)
    if(!errors.isEmpty()){
        return res.status(400).json({message:errors.array()[0].msg})
    }
    return next()
}

const router=express.Router()

router.post('/create',validateRegister,rejectInvalidInput,createUser)
router.post('/login',loginLimiter,validateLogin,rejectInvalidInput,loginUser)
router.post('/admin/login',loginLimiter,validateLogin,rejectInvalidInput,loginAdmin)
router.post('/password/forgot',passwordResetRequestLimiter,validateResetRequest,rejectInvalidInput,requestPasswordReset)
router.post('/password/reset',passwordResetLimiter,validateReset,rejectInvalidInput,resetPassword)
router.get('/',protectUser,admin,getAlluser)
router.get('/:id',protectUser,admin,getUserById)
router.delete('/:id',protectUser,admin,deleteUser)

export default router