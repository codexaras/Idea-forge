import { z } from "zod";

export const emergencySchema = z.object({
  patientName: z.string().min(1, "Patient name is required").max(120),
  phone: z.string().min(5, "Phone number is required").max(20),
  age: z.coerce.number().int().min(0).max(130),
  symptoms: z.string().min(3, "Please describe the symptoms").max(2000),
  existingConditions: z.string().max(2000).optional().or(z.literal("")),
  address: z.string().min(5, "Emergency address is required").max(500),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
});

export type EmergencyInput = z.infer<typeof emergencySchema>;
