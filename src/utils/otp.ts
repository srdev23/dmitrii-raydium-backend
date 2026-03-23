import nodemailer from "nodemailer";
import { config, SMTP_KEY, SMTP_USER } from "../config";

const transporter = nodemailer.createTransport({
  host: "smtp-relay.brevo.com",
  port: 587,
  secure: false,
  auth: {
    user: SMTP_USER,
    pass: SMTP_KEY,
  },
});

const getEmailHTML = (code: string) => {
  return `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 30px; background-color: #121212; border-radius: 15px; color: #ffffff;">
  <div style="text-align: center; margin-bottom: 30px;">
    <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAMAAABF0y+mAAAA/1BMVEVHcExFa/1hUP5oSv6KLv1QXf9WWP5cU/5oSf5tRf56Ov2KL/1Ba/5Aav9EZ/9cVP5Se+53Pf2DNP2LLf1BefY5ePo5dvyIMP2SJ/yUJPxCjepAiO46efqYIvypFfxKoNtGl+JKoNyfHPypFfxLo9lJnN5DkOizDPynGP1Kn9w9gfM5dvxJY/9iTv6zDPxUt8hOqdQ+g/E7ffZKYv5jTv6wDvtnSv6xDfxfUf5RsM+fHPxDaP9iTv6cH/xInN5CjOs9gfNAav9LYv9VusdFlOQ7bv9HZP9EkueRKP1Cjeo9bP+JL/1WusZSs81XvMRSss1PqtM8f/VFkuVCjOtFlOSv/EiOAAAAVXRSTlMAFMz8NJj/qH3/xxFe/+UrCrj/jjLk/uv/Xr/+j//bjv8RnYP/7Df/QSpAoJ5Zbif/cfv/2E2ZX+n/0knGcF7v4Owd/2fssv/SP8rV8TSHv+u/rn/LvMJxywAAAQxJREFUeAGNkUOiRDEQRW/btm3btrn/rXxUBi/tPpPCiYOvEYkl0ldOJlcoVWrNM6XV6Q2A0WS24B6rza4FIXU4XeAxuj1eoXL5/NzWgaA7BJ5wBGCEorE47vEnkhRTUQrpTCaTzcpyTCYSeYqFIoVS2W7XVeTyKlWaGnhpFBEKSZ3KRkOQAk0V2zTPZAs8VQmF9jPZkXeZ7PGyPxgObbZRRT6+kRMKU4+nXLbP5iI8kwsrRSOTyzu5+t9SN38tsdZZn8h+kF54vM5SuWEyNNnucIdGbU6CsZ8cQuCpq0xG4bMPrYCgtPKmATy7Y7QPwjrTaXFPPxpLAcaT3YtnBILni+cUwnNC10Ec3/ILS0YiOxf6M7kAAAAASUVORK5CYII=" alt="Raydium Logo" style="width: 50px;">
  </div>
  
  <h2 style="color: #14F195; text-align: center; font-size: 28px; margin-bottom: 25px;">
    Welcome to Solana Raydium Sniper Bot! 🚀
  </h2>

  <p style="color: #14F195; text-align: center; margin-bottom: 15px; font-size: 16px;">
    Your Verification Code is:
  </p>
  <div 
  style="background: linear-gradient(145deg, #1a1a1a, #2d2d2d); padding: 25px; border-radius: 12px; margin: 30px 0; box-shadow: 0 4px 15px rgba(20,241,149,0.1); cursor: pointer; position: relative;"
>
  <h1 style="color: #ffffff; text-align: center; letter-spacing: 8px; margin: 0; font-size: 36px; font-weight: 600; text-shadow: 0 0 10px rgba(20,241,149,0.3);">
    ${code}
  </h1>
</div>
  <p style="color: #a0a0a0; text-align: center; font-size: 14px;">
    This code will expire in 5 minutes.
  </p>

  <div style="margin: 40px 0; padding: 20px; background-color: #1a1a1a; border-radius: 10px; border-left: 4px solid #14F195;">
    <p style="color: #e0e0e0; margin: 0; font-size: 14px; line-height: 1.6;">
      🔒 If you didn't request this code, please ignore this email.
    </p>
  </div>

  <hr style="border: none; border-top: 1px solid #2d2d2d; margin: 30px 0;">

  <footer style="text-align: center; color: #808080; font-size: 13px;">
    <p style="margin-bottom: 10px;">
      Raydium Sniper Bot - Trade Smarter, Profit Faster
    </p>
    <div style="margin-top: 15px;">
      <a href="${config.serverLink}" style="color: #14F195; text-decoration: none; margin: 0 10px;">Website</a>
    </div>
  </footer>
</div>`;
};

export const sendOTP2Email = async ({
  email,
  code,
}: {
  email: string;
  code: string;
}) => {
  try {
    const mailOptions = {
      from: `"Raydium" <noreply@loyaltyjam.com>`,
      to: email,
      subject: "🚀 Solana Raydium Sniper Bot 🚀",
      text: `Hello`,
      html: getEmailHTML(code),
    };
    const info = await transporter.sendMail(mailOptions);
  } catch (error) {
    console.error("Error occurred:", error);
  }
};

export const generateRandomOTP = () => {
  const upperCase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const specialChars = "#@$%&*";
  const lowerCase = "abcdefghijklmnopqrstuvwxyz";
  const numbers = "0123456789";

  const allChars = numbers + upperCase + lowerCase + specialChars;
  let otp = "";

  // Ensure at least one of each type
  otp += numbers[Math.floor(Math.random() * numbers.length)];
  otp += upperCase[Math.floor(Math.random() * upperCase.length)];
  otp += lowerCase[Math.floor(Math.random() * lowerCase.length)];
  otp += specialChars[Math.floor(Math.random() * specialChars.length)];

  // Fill remaining length with random characters
  while (otp.length < 8) {
    otp += allChars[Math.floor(Math.random() * allChars.length)];
  }

  // Shuffle the OTP
  return otp
    .split("")
    .sort(() => Math.random() - 0.5)
    .join("");
};
