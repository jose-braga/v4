import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
    service: "GandiMail",
    auth: {
        user: process.env.EMAIL_USERNAME,
        pass: process.env.EMAIL_PASSWORD
    }
})

export async function sendPasswordResetEmail(to, resetUrl) {
    const info = await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to,
        subject: 'LAQV/UCIBIO - Reset your password on data management platform',
        text: `We received a request to reset your password. Open this link to choose a new one (valid for 1 hour):\n\n${resetUrl}\n\nIf you didn't request this, you can ignore this email.`,
        html: `
            <p>We received a request to reset your password.</p>
            <p><a href="${resetUrl}">Click here to choose a new password</a> (valid for 1 hour).</p>
            <p>If you didn't request this, you can safely ignore this email.</p>

            <p>Best regards,<br/>LAQV/UCIBIO Platform</p>
        `,
    })
    console.log('Message %s sent: %s', info.messageId, info.response);
}

const eur = (x) => `${Number(x).toFixed(2)} €`

async function send(to, subject, text) {
    const info = await transporter.sendMail(
        { 
            from: process.env.SMTP_FROM, 
            //to,
            to: 'josecbraga@gmail.com',
            subject, 
            text 
        })
    console.log('Message %s sent: %s', info.messageId, info.response)
}

// order = { id, account, requester, total_cost_tax }
export const sendNewOrderEmail = (to, order) =>
    send(
        to,
        `LAQV/UCIBIO Warehouse - New order #${order.id} to approve`,
        `${order.requester} placed order #${order.id} on account "${order.account}" ` +
            `(total with tax: ${eur(order.total_cost_tax)}).\n\nPlease review it on the data management platform.\n\n` +
            `Best regards,\nLAQV/UCIBIO Platform`
    )

export const sendOrderApprovedEmail = (to, order) =>
    send(
        to,
        `LAQV/UCIBIO Warehouse - Order #${order.id} approved`,
        `Your order #${order.id} on account "${order.account}" (total with tax: ${eur(order.total_cost_tax)}) ` +
            `has been approved. You will be notified when it is finished.\n\nBest regards,\nLAQV/UCIBIO Platform`
    )

export const sendOrderFinishedEmail = (to, order) =>
    send(
        to,
        `LAQV/UCIBIO Warehouse - Order #${order.id} finished`,
        `Your order #${order.id} on account "${order.account}" is finished (total with tax: ${eur(order.total_cost_tax)}). ` +
            `You can see the delivered items in your orders history.\n\nBest regards,\nLAQV/UCIBIO Platform`
    )

export const sendOrderRejectedEmail = (to, order) =>
    send(
        to,
        `LAQV/UCIBIO Warehouse - Order #${order.id} rejected`,
        `Your order #${order.id} on account "${order.account}" has been rejected.\n\nBest regards,\nLAQV/UCIBIO Platform`
    )