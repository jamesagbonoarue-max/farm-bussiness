import mongoose from 'mongoose';

const livestockSchema = mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    type: {
        type: String,
        required: true,
        enum: ['cow', 'goat', 'sheep', 'chicken', 'turkey', 'pig']
    },
    price: {
        type: Number,
        required: true,
        min: 0
    },
    weight: {
        type: Number,
        required: true
    },
    available: {
        type: Boolean,
        default: true
    },
    image: {
        type: String,
        required: true,
    },
    imagePublicId: {
        type: String,
    },
    description: {
        type: String,
        required: true
    }
}, { timestamps: true });

const Livestock = mongoose.model('Livestock', livestockSchema);

export default Livestock;