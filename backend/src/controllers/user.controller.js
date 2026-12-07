import User from '../models/user.js'

export const createUser=async(req,res)=>{
    try{
    const {name,password,email}=req.body;
    const user=await User.create({name,password,email,role:'user'})
    return res.status(201).json({
        success:true,
        data:{id:user._id,name:user.name,email:user.email,role:user.role}
    })
    }catch(error){
        if(error.name==='ValidationError'){
            const message=Object.values(error.errors).map(val=>val.message)
            return res.status(400).json({ERROR:message})
        }
        if(error.code===11000){
            return res.status(400).json({message:`duplicate account`})
        }

        return res.status(500).json({message:"Unable to create account"})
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
      const {id}=req.params;
       if(!id){
        res.status(400).json(`user id is required`)
       }
       const user=await User.findById(id)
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
        const {id}=req.params;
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