import { z } from 'zod';

export const contactSchema = z.object({
  name: z
    .string()
    .min(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
    .max(100, { message: 'El nombre no puede superar los 100 caracteres.' }),
  email: z
    .string()
    .max(254, { message: 'El correo electrónico no puede superar los 254 caracteres.' })
    .email({ message: 'El correo electrónico no es válido.' }),
  message: z
    .string()
    .min(10, { message: 'El mensaje debe tener al menos 10 caracteres.' })
    .max(5000, { message: 'El mensaje no puede superar los 5000 caracteres.' }),
});
