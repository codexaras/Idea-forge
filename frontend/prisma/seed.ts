/**
 * Demo seed data — city: Hyderabad, India.
 * Change the coordinates below to demo in another city.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const hospitals = [
  { name: "Apollo Hospitals Jubilee Hills", address: "Road No 72, Jubilee Hills, Hyderabad", latitude: 17.4239, longitude: 78.4118, general: 12, icu: 4, vent: 3, docs: 6, specs: ["cardiac", "trauma", "stroke"] },
  { name: "Care Hospitals Banjara Hills", address: "Road No 1, Banjara Hills, Hyderabad", latitude: 17.4156, longitude: 78.4488, general: 8, icu: 2, vent: 2, docs: 4, specs: ["cardiac", "stroke"] },
  { name: "Osmania General Hospital", address: "Afzal Gunj, Hyderabad", latitude: 17.3724, longitude: 78.4750, general: 20, icu: 3, vent: 2, docs: 8, specs: ["trauma", "burn"] },
  { name: "NIMS Punjagutta", address: "Punjagutta, Hyderabad", latitude: 17.4241, longitude: 78.4535, general: 15, icu: 5, vent: 4, docs: 7, specs: ["cardiac", "trauma", "stroke", "pediatric"] },
  { name: "Yashoda Hospitals Secunderabad", address: "Alexander Road, Secunderabad", latitude: 17.4399, longitude: 78.4983, general: 10, icu: 3, vent: 2, docs: 5, specs: ["cardiac", "pediatric"] },
  { name: "Sunshine Hospital Gachibowli", address: "Gachibowli, Hyderabad", latitude: 17.4401, longitude: 78.3489, general: 6, icu: 0, vent: 0, docs: 3, specs: ["trauma"] },
];

const ambulances = [
  { vehicleNo: "TS09-AMB-101", status: "AVAILABLE", latitude: 17.4300, longitude: 78.4200, equipment: ["oxygen", "defibrillator", "stretcher"] },
  { vehicleNo: "TS09-AMB-102", status: "AVAILABLE", latitude: 17.4000, longitude: 78.4700, equipment: ["oxygen", "stretcher"] },
  { vehicleNo: "TS09-AMB-103", status: "AVAILABLE", latitude: 17.4450, longitude: 78.3800, equipment: ["oxygen", "defibrillator", "ventilator", "stretcher"] },
  { vehicleNo: "TS09-AMB-104", status: "AVAILABLE", latitude: 17.3800, longitude: 78.4500, equipment: ["oxygen", "stretcher"] },
  { vehicleNo: "TS09-AMB-105", status: "AVAILABLE", latitude: 17.4500, longitude: 78.5000, equipment: ["oxygen", "defibrillator", "stretcher"] },
  { vehicleNo: "TS09-AMB-106", status: "OFFLINE", latitude: 17.4100, longitude: 78.4300, equipment: ["oxygen"] },
  { vehicleNo: "TS09-AMB-107", status: "AVAILABLE", latitude: 17.4600, longitude: 78.4100, equipment: ["oxygen", "ventilator", "stretcher"] },
  { vehicleNo: "TS09-AMB-108", status: "OFFLINE", latitude: 17.3600, longitude: 78.4800, equipment: ["stretcher"] },
];

async function main() {
  await prisma.dispatch.deleteMany();
  await prisma.emergencyRequest.deleteMany();
  await prisma.hospitalResource.deleteMany();
  await prisma.hospital.deleteMany();
  await prisma.ambulance.deleteMany();

  for (const h of hospitals) {
    await prisma.hospital.create({
      data: {
        name: h.name,
        address: h.address,
        latitude: h.latitude,
        longitude: h.longitude,
        resources: {
          create: {
            generalBedsAvailable: h.general,
            icuBedsAvailable: h.icu,
            ventilatorsAvailable: h.vent,
            emergencyDoctors: h.docs,
            specializations: h.specs,
          },
        },
      },
    });
  }

  for (const a of ambulances) {
    await prisma.ambulance.create({
      data: {
        vehicleNo: a.vehicleNo,
        status: a.status as "AVAILABLE" | "OFFLINE",
        latitude: a.latitude,
        longitude: a.longitude,
        equipment: a.equipment,
      },
    });
  }

  console.log(`Seeded ${hospitals.length} hospitals and ${ambulances.length} ambulances.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
