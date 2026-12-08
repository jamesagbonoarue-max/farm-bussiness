import express from 'express'
import dotenv from 'dotenv'
import connectDB from './config/db.js'
import userRoutes from './routes/user.routes.js'
import settingsRoutes from './routes/setting.routes.js'
import orderRoutes from './routes/order.routes.js'
import cors from 'cors'
import helmet from 'helmet'
import mongoose from 'mongoose'
dotenv.config()
const livestockRoutes = (await import('./routes/livestock.routes.js')).default
const PORT = process.env.PORT || 5000
const app=express()
const allowedOrigins = (process.env.CORS_ORIGINS || 'https://farm-bussiness.vercel.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true)
        }
        return callback(new Error(`Origin ${origin} is not allowed by CORS`))
    }
}))
app.use(helmet())
app.use(express.json())

app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' })
})

app.get('/ready', (_req, res) => {
    const ready = mongoose.connection.readyState === 1
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'database unavailable' })
})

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




app.use('/api/auth',userRoutes);
app.use('/api/settings',settingsRoutes);
app.use('/api/livestock',livestockRoutes);
app.use('/api/orders',orderRoutes);
const server = app.listen(PORT, '0.0.0.0', () => {
    const address = server.address()
    console.log(`app is listening on port ${typeof address === 'object' && address ? address.port : PORT}`)
})
connectDB()
