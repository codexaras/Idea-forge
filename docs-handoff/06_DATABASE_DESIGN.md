# Database Design

## Minimal Prisma schema

```prisma
enum Severity {
  LOW
  MEDIUM
  HIGH
  CRITICAL
}

enum EmergencyStatus {
  RECEIVED
  ASSESSING
  MATCHING_RESOURCES
  DISPATCHED
  EN_ROUTE_TO_PATIENT
  PATIENT_PICKED_UP
  EN_ROUTE_TO_HOSPITAL
  COMPLETED
  FAILED
}

enum AmbulanceStatus {
  AVAILABLE
  ASSIGNED
  OFFLINE
}

model Hospital {
  id           String             @id @default(cuid())
  name         String
  address      String
  latitude     Float
  longitude    Float
  resources    HospitalResource?
  dispatches   Dispatch[]
  createdAt    DateTime           @default(now())
  updatedAt    DateTime           @updatedAt
}

model HospitalResource {
  id                    String   @id @default(cuid())
  hospitalId            String   @unique
  generalBedsAvailable  Int      @default(0)
  icuBedsAvailable      Int      @default(0)
  ventilatorsAvailable  Int      @default(0)
  emergencyDoctors      Int      @default(0)
  specializations       String[]
  hospital              Hospital @relation(fields: [hospitalId], references: [id], onDelete: Cascade)
  updatedAt             DateTime @updatedAt
}

model Ambulance {
  id           String          @id @default(cuid())
  vehicleNo    String          @unique
  status       AmbulanceStatus @default(AVAILABLE)
  latitude     Float
  longitude    Float
  equipment    String[]
  dispatches   Dispatch[]
  createdAt    DateTime        @default(now())
  updatedAt    DateTime        @updatedAt
}

model EmergencyRequest {
  id                 String          @id @default(cuid())
  patientName        String
  phone              String
  age                Int
  symptoms           String
  existingConditions String?
  address            String
  latitude           Float?
  longitude          Float?
  severity           Severity?
  emergencyCategory  String?
  status             EmergencyStatus @default(RECEIVED)
  dispatch           Dispatch?
  createdAt          DateTime        @default(now())
  updatedAt          DateTime        @updatedAt
}

model Dispatch {
  id                       String           @id @default(cuid())
  emergencyRequestId       String           @unique
  ambulanceId              String
  hospitalId               String
  ambulanceToPatientKm     Float
  ambulanceToPatientMin    Float
  patientToHospitalKm      Float
  patientToHospitalMin     Float
  routeToPatientGeometry   Json?
  routeToHospitalGeometry  Json?
  status                   EmergencyStatus  @default(DISPATCHED)
  emergencyRequest         EmergencyRequest @relation(fields: [emergencyRequestId], references: [id])
  ambulance                Ambulance        @relation(fields: [ambulanceId], references: [id])
  hospital                 Hospital         @relation(fields: [hospitalId], references: [id])
  createdAt                DateTime         @default(now())
  updatedAt                DateTime         @updatedAt
}
```

## Demo seed data

Seed:

- 5 to 8 hospitals around the demo city
- Different ICU/general bed counts
- Different specializations
- 6 to 10 ambulances with coordinates
- A mix of AVAILABLE and OFFLINE ambulances

## Data ownership

For the MVP, Next.js through Prisma should own all database writes.

The FastAPI service should preferably receive candidate hospital and ambulance data from Next.js. This avoids maintaining Prisma and a second Python ORM simultaneously.

Alternative:
FastAPI may use direct SQL through `asyncpg`, but this adds complexity and is not necessary for the hackathon.
