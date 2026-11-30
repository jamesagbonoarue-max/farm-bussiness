import Settings from '../models/setting.js'

export const createSetting=async(req,res)=>{
    try{
    const {whatsappNumber,bankAccount,accountName,bankName,deliveryFee}=req.body;
    const settings=await Settings.create({whatsappNumber,bankAccount,accountName,bankName,deliveryFee})
    res.status(201).json({success:true,data:settings})
    }catch(error){
        res.status(500).json({message:`internal server error ${error}`})
    }
}

export const getSettings=async(req,res)=>{
    try{
        const settings=await Settings.find({})
        if(!settings){
            res.status(400).json({message:`no settings found`})
        }
        res.status(200).json({settings:settings})
    }catch(error){
        res.status(500).json({message:`internal server error ${error}`})
    }
}

export const updateSettings=async(req,res)=>{
    try{
        const {whatsappNumber,bankAccount,accountName,bankName,deliveryFee}=req.body;
        const settings=await Settings.find({})
        if(!settings) settings=new Settings()
            if(whatsappNumber !== undefined) settings.whatsappNumber=whatsappNumber
            if(bankAccount !== undefined) settings.bankAccount=bankAccount
            if(accountName !== undefined) settings.accountName=accountName
            if(bankName !== undefined) settings.bankName=bankName
            if(deliveryFee !== undefined) settings.deliveryFee=deliveryFee
        await settings.save()
        res.json(settings)
    }catch(error){
        res.status(500).json({message:`internal server error ${error}`})
    }
}