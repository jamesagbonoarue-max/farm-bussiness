import mongoose from 'mongoose'

const connectDB=async()=>{
    try{
       const conn=await mongoose.connect(process.env.MONGO_DB);
       console.log(`mongodb is connected ${mongoose.connection.host}`)
    }catch(error){
       console.log(`ERROR:${error}`) 
       process.exit(1)
    }
}
export default connectDB;