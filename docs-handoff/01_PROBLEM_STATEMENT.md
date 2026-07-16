# Problem Statement

## AAIPS1 — Automated Medical Emergency Response and Ambulance Dispatch

### Goal

Build an independent AI agent that acts as a fully automated emergency dispatcher to get ambulances to patients faster.

### Expected features

#### 1. Patient assessment

The system must understand how severe the medical emergency is.

Input may include:

- Symptoms
- Patient age
- Existing medical conditions
- Patient location

Minimum output:

- Severity: Low, Medium, High or Critical
- Emergency category

#### 2. Resource matching

The system must automatically check which nearby hospitals have open beds and suitable resources.

Minimum hospital data:

- Name
- Latitude and longitude
- General beds available
- ICU beds available
- Ventilators available
- Relevant specialization or emergency capability

#### 3. Autonomous ambulance dispatch

The system must:

- Find available ambulances
- Determine the closest suitable ambulance
- Calculate the route from ambulance to patient
- Calculate the route from patient to hospital
- Use traffic-aware data where possible
- Create the dispatch automatically
- Avoid requiring a human dispatcher

## MVP scope

The hackathon MVP must demonstrate this complete flow:

1. User submits an emergency.
2. AI assesses severity.
3. System finds suitable hospitals with resources.
4. System chooses an available ambulance.
5. Routing system calculates ETAs.
6. Dispatcher agent creates a dispatch assignment.
7. Frontend shows the result and route.

## Out of scope for the first version

Do not prioritize these until the core flow works:

- Authentication
- SMS alerts
- Push notifications
- Voice input
- Family notifications
- Advanced analytics
- Payment systems
- Government integrations
- Production-grade medical certification
