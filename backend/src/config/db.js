import mongoose from 'mongoose'

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

const connectDB = async () => {
    while (mongoose.connection.readyState !== 1) {
        try {
            if (!process.env.MONGO_DB) {
                throw new Error('MONGO_DB is not configured')
            }
            await mongoose.connect(process.env.MONGO_DB, { serverSelectionTimeoutMS: 10000 })
            console.log(`mongodb is connected ${mongoose.connection.host}`)
        } catch (error) {
            console.error(`MongoDB connection failed; retrying in 5 seconds: ${error.message}`)
            await wait(5000)
        }
    }
}

export default connectDB;