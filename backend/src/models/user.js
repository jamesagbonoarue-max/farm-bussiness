import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
const userSchema=mongoose.Schema({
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
        select:false
    },role:{
        type:String,
        enum:['user','admin'],
        default:'user'
    },phone:{
        type:String,
        default:''
    },resetCodeHash:{
        type:String,
        select:false
    },resetCodeExpiresAt:{
        type:Date,
        select:false
    },resetCodeAttempts:{
        type:Number,
        default:0,
        select:false
    }
},{timestamps:true})

userSchema.pre('save',async function(){
    if(!this.isModified('password')){
        return
    }
    const salt=await bcrypt.genSalt(10)
    this.password=await bcrypt.hash(this.password,salt)
})
userSchema.methods.matchPassword = async function(enterPassword) {
    return await bcrypt.compare(enterPassword, this.password);
};



const User=mongoose.model('User',userSchema)
export default User;