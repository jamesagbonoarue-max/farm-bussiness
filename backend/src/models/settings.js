import mongoose from 'mongoose'

const settingSchema=mongoose.Schema({
    whatsappNumber:{
        type:String,
        default:''
    },bankAccount:{
        type:String,
        default:''
    },accountName:{
        type:String,
        default:''
    },bankName:{
        type:String,
        default:''
    },deliveryFee:{
        type:Number,
        default:0
    }
},{timestamps:true})

const Settings=mongoose.model('Settings',settingSchema)
export default Settings;