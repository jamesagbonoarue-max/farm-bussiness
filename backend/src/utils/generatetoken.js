import jwt from 'jsonwebtoken'

 const generatetoken=(id)=>{
    return jwt.sign({id}, process.env.JSON_WEB_TOKEN, {
        expiresIn: '30d'
    });
}

export default generatetoken;