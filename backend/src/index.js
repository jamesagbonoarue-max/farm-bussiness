import express from 'express'
import dotenv from 'dotenv'
import connectDB from './config/db.js'
import userRoutes from './routes/user.routes.js'
import settingsRoutes from './routes/setting.routes.js'
import cors from 'cors'
import helmet from 'helmet'
const PORT=process.env.PORT || 6000
const app=express()
dotenv.config()

await connectDB()
app.use(cors())
app.use(helmet())
app.use(express.json())
app.use('/api/auth',userRoutes);
app.use('/api/settings',settingsRoutes);
app.listen(PORT,()=>{
    console.log(`app is listen at port ${PORT}`)
})