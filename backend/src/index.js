import express from 'express'
import dotenv from 'dotenv'
import connectDB from './config/db.js'
import userRoutes from './routes/user.routes.js'
import settingsRoutes from './routes/setting.routes.js'
import orderRoutes from './routes/order.routes.js'
import cors from 'cors'
import helmet from 'helmet'
dotenv.config()
const livestockRoutes = (await import('./routes/livestock.routes.js')).default
const PORT=process.env.PORT 
const app=express()

const users=[
    {id:1,user:0},
     {id:1,user:1},
      {id:1,user:2},
       {id:1,user:2},
        {id:1,user:3},
         {id:1,user:4},
          {id:1,user:5},
           {id:1,user:6}
]
app.get('/usercollection',async(req,res)=>{
    res.send(users)
})




await connectDB()
app.use(cors())
app.use(helmet())
app.use(express.json())
app.use('/api/auth',userRoutes);
app.use('/api/settings',settingsRoutes);
app.use('/api/livestock',livestockRoutes);
app.use('/api/orders',orderRoutes);
app.listen(PORT,()=>{
    console.log(`app is listen at port ${PORT}`)
})