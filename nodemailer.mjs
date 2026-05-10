import nodemailer from 'nodemailer';

// Create a transporter object using SMTP transport    
const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
//     port: 587,
//     secure: false, // true for 465, false for other ports
    auth: {
        user: 'krishnapodaiya@gmail.com', 
        pass: 'kjtz vvnp nnmt ckio',
    },
});

// Function to send an email
            const info = await transporter.sendMail({
                from: '"Krishna" <krishnapodaiya@gmail.com>',
                to: 'jethalaltiwari631@gmail.com', // list of receivers
                subject: 'Hello world', 
               //  text: 'Hello world?',
                html: '<h2 style = "color: orange;">Hello world?</h2>',
            });

            console.log('Message sent: %s', info.messageId);