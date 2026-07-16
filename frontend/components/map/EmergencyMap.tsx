"use client";

import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function pin(glyph: string, variant: string) {
  return L.divIcon({
    className: "",
    html: `<div class="map-pin map-pin--${variant}"><span class="material-symbols-outlined">${glyph}</span></div>`,
    iconSize: [38, 44],
    iconAnchor: [19, 44],
    popupAnchor: [0, -46],
  });
}

export interface MapProps {
  patient?: { lat: number; lon: number; label: string } | null;
  ambulance?: {
    lat: number; lon: number; label: string;
    status?: string; carrier?: string | null; driverName?: string | null; driverPhone?: string | null;
  } | null;
  hospital?: { lat: number; lon: number; label: string } | null;
  routeToPatient?: [number, number][] | null; // GeoJSON [lon, lat] pairs
  routeToHospital?: [number, number][] | null;
  otherHospitals?: { lat: number; lon: number; label: string; detail?: string }[];
  fullHeight?: boolean;
}

function toLatLng(coords?: [number, number][] | null): [number, number][] {
  return (coords ?? []).map(([lon, lat]) => [lat, lon]);
}

export default function EmergencyMap({ patient, ambulance, hospital, routeToPatient, routeToHospital, otherHospitals, fullHeight }: MapProps) {
  const points: [number, number][] = [];
  if (patient) points.push([patient.lat, patient.lon]);
  if (ambulance) points.push([ambulance.lat, ambulance.lon]);
  if (hospital) points.push([hospital.lat, hospital.lon]);
  const center: [number, number] = points.length
    ? [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length]
    : [20.59, 78.96];

  const bounds = points.length >= 2 ? L.latLngBounds(points).pad(0.2) : undefined;

  return (
    <MapContainer
      center={center}
      zoom={13}
      bounds={bounds}
      style={{ height: fullHeight ? "100%" : 420, width: "100%", borderRadius: fullHeight ? 0 : 12 }}
      scrollWheelZoom
    >
      <TileLayer attribution="&copy; OpenStreetMap &copy; CARTO" url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />
      {routeToPatient && (
        <Polyline positions={toLatLng(routeToPatient)} pathOptions={{ color: "#e8740c", weight: 5, opacity: 0.9 }} />
      )}
      {routeToHospital && (
        <Polyline positions={toLatLng(routeToHospital)} pathOptions={{ color: "#0c9f6e", weight: 5, dashArray: "8 8", opacity: 0.9 }} />
      )}
      {(otherHospitals ?? []).map((h, i) => (
        <Marker key={i} position={[h.lat, h.lon]} icon={pin("add", "dot map-pin--full")}>
          <Popup>
            {h.label}
            {h.detail ? <><br /><span style={{ fontSize: 11 }}>{h.detail}</span></> : null}
            <br /><i style={{ fontSize: 11 }}>Not selected for this emergency</i>
          </Popup>
        </Marker>
      ))}
      {patient && (
        <Marker position={[patient.lat, patient.lon]} icon={pin("personal_injury", "patient")}>
          <Popup>Patient — {patient.label}</Popup>
        </Marker>
      )}
      {ambulance && (
        <Marker position={[ambulance.lat, ambulance.lon]} icon={pin("ambulance", "ambulance")}>
          <Popup>
            <b>{ambulance.label}</b>
            {ambulance.status ? <><br />Status: <b>{ambulance.status}</b></> : null}
            {ambulance.carrier ? <><br />{ambulance.carrier}</> : null}
            {ambulance.driverName ? <><br />Driver: {ambulance.driverName}</> : null}
            {ambulance.driverPhone ? <><br /><a href={`tel:${ambulance.driverPhone}`}>{ambulance.driverPhone}</a></> : null}
          </Popup>
        </Marker>
      )}
      {hospital && (
        <Marker position={[hospital.lat, hospital.lon]} icon={pin("local_hospital", "hospital")}>
          <Popup>Destination — {hospital.label}</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
