import mongoose from 'mongoose'

const settingSchema=mongoose.Schema({
    whatsappNumber:{
        type:String,
        trim:true,
        maxlength:32,
        default:''
    },bankAccount:{
        type:String,
        trim:true,
        maxlength:64,
        default:''
    },accountName:{
        type:String,
        trim:true,
        maxlength:100,
        default:''
    },bankName:{
        type:String,
        trim:true,
        maxlength:100,
        default:''
    },deliveryFee:{
        type:Number,
        min:0,
        max:1000000000,
        default:0
    }
},{timestamps:true})

const Settings=mongoose.model('Settings',settingSchema)
export default Settings;