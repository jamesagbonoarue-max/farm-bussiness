import User from "../models/user.js"
import jwt from '../utils/generatetoken.js'


 export const protectUser=async(req,res,next)=>{
    let token;
    if(req.headers.authorization && 
        req.headers.authorization.startWith('Bearer')
    ){
    try{
       token=req.headers.authorization.split(' ')[0]
       const decoded=await jwt.verify(token,process.env.JSON_WEB_TOKEN)
       const user=await User.findById(decoded.id).select('-password')

        
       if(!isValid){
        res.status(404).json({message:`invalid user or not Found`})
       }
       req.user=user
       next()
    }catch(error){
       res.status(500).json({message:`internal server error ${error}`})
    }
    if(!token){
        res.status(400).json({message:`invalid User`})
    }
}
}
export const admin=(req,res,next)=>{
    try{
        if(req.user && req.user.role==='admin'){
            next()
        }
    }catch(error){
        res.status(401).json({message:'not authorized as an admin'})
    }
}
