import User from '../models/user.js'
import {generatetoken} from '../utils/generatetoken.js'

const loginUser=async(req,res)=>{
    try{
        const {email,password}=req.body;
        const user=await User.findOne({email}).select('+password')
        if(!user || user.role !== 'user'){
            return res.status(400).json({message:`invalid email`})
        }
        const isMatch=await user.matchPassword(password)
        if(!isMatch){
            return res.status(400).json({message:`invalid password`})
        }
        return res.json({
            id:user._id,
            name:user.name,
            email:user.email,
            role:user.role,
            token:generatetoken(user._id)
        })
    }catch(error){
        res.status(500).json({message:`internal server error ${error}`})
    }
}

const loginAdmin=async(req,res)=>{
    try{
      const {email,password}=req.body;
      const user=await User.findOne({email}).select('+password')
        if(!user || user.role !== 'admin'){
            return res.status(400).json({message:`invalid email`})
        }
        const isMatch=await user.matchPassword(password)
        if(!isMatch){
            return res.status(400).json({message:`invalid password`})
        }
        return res.json({
            id:user._id,
            name:user.name,
            email:user.email,
            role:user.role,
            token:generatetoken(user._id)
        })
    }catch(error){
        res.status(500).json({message:`internal server error ${error}`})
    }
}

export {loginUser, loginAdmin}