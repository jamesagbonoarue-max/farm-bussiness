import User from '../models/user.js'

export const createUser=async(req,res)=>{
    try{
    const {name,password,email}=req.body;
    const user=await User.create({name,password,email})
    res.status(201).json({success:true,data:user})
    }catch(error){
        if(error.name==='ValidationError'){
     const message=Object.values(error.errors).map(val=>val.message)
            res.status(400).json({ERROR:message})
        }
        if(error.code===11000){
            res.status(400).json({message:`duplicate account`})
        }

        res.status(500).json({message:`internal server error ${error}`})
    }
}

export const getAlluser=async(req,res)=>{
    try{
       const user=await User.find({}).select('-password')
       if(!user){
        res.status(400).json({message:`no user registered`})
       }
       res.status(200).json({userdata:user})
    }catch{
      res.status(500).json({message:`internal server error ${error}`})
    }
}

export const getUserById=async(req,res)=>{
    try{
      const {id}=req.param;
       if(!id){
        res.status(400).json(`user id is required`)
       }
       const user=await User.findOne({id})
       if(!user){
        res.status(400).json({message:`invalid id`})
       }
       res.status(200).json({UserInfo:user})
    }catch(error){
       res.status(500).json({message:`internal server error ${error}`})
    }
}

export const deleteUser=async(req,res)=>{
    try{
        const {id}=req.parem;
        if(!id){
             res.status(400).json(`user id is required`)
       }
       const user =await User.findByIdAndDelete(id)
       if(!user){
        res.status(404).json({message:`user not found`})
       }
       res.status(200).json({message:`user deleted successfully`})
    }catch(error){
        res.status(500).json({message:error})
    }
}