// Orígenes permitidos, compartidos por Express y Socket.IO.
export const getAllowedOrigins = (): string[] =>
  process.env.NODE_ENV === 'production'
    ? ['https://andr3s-o7alvaro-portafolio.vercel.app']
    : ['http://localhost:3000', 'http://localhost:5173', 'https://andr3s-o7alvaro-portafolio.vercel.app'];
