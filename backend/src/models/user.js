import mongoose from 'mongoose'

const userSchema=mongoose.schema({
    name:{
        required:[true,'your user name is required'],
        type:String,
        unique:true
    },email:{
        type:String,
        required:true,
        match: [/^\S+@\S+\.\S+$/, 'Please add valid email'],
        unique:true
    },password:{
        required:[true,'user password is required'],
        type:String,
        unique:true,
        select:false
    },role:{
        type:String,
        enum:['user','admin'],
        default:'user'
    },phone:{
        type:String,
        default:''
    }
})

pre.userSchema('save',async function(next){
    if(!this.isModified('password')){
        next()
    }
    const salt=await bcrypt.genSalt(10)
    this.password=await bcrypt.hash(salt,this.password)
})
userSchema.method.matchPassword=async function(enterPassword){
    return await bcrypt.compare(enterPassword,this.password)
}



const User=mongoose.model('User',userSchema)
export default User;