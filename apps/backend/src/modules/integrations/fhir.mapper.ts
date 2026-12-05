import { AppointmentStatus, EncounterStatus } from '@prisma/client';
import { ConflictError } from '../../utils/errors';

export function mapAppointmentStatusToFhir(status: AppointmentStatus): string {
  switch (status) {
    case AppointmentStatus.SCHEDULED:
    case AppointmentStatus.CONFIRMED:
      return 'booked';
    case AppointmentStatus.CHECKED_IN:
      return 'arrived';
    case AppointmentStatus.IN_PROGRESS:
      return 'checked-in';
    case AppointmentStatus.COMPLETED:
      return 'fulfilled';
    case AppointmentStatus.CANCELLED:
      return 'cancelled';
    case AppointmentStatus.NO_SHOW:
      return 'noshow';
  }
}

export function mapEncounterStatusToFhir(status: EncounterStatus): string {
  switch (status) {
    case EncounterStatus.OPEN:
      return 'planned';
    case EncounterStatus.IN_PROGRESS:
      return 'in-progress';
    case EncounterStatus.COMPLETED:
      return 'finished';
    case EncounterStatus.CANCELLED:
      return 'cancelled';
  }
}

export function mapPatientToFhir(patient: {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  gender: string;
  isActive: boolean;
}) {
  const g = patient.gender.toLowerCase();
  const fhirGender = g === 'male' ? 'male' : g === 'female' ? 'female' : 'other';
  return {
    resourceType: 'Patient',
    id: patient.id,
    active: patient.isActive,
    identifier: [{ system: 'urn:medicore:synthetic:mrn', value: patient.mrn }],
    name: [{ use: 'official', family: patient.lastName, given: [patient.firstName] }],
    gender: fhirGender,
    birthDate: patient.dateOfBirth.toISOString().slice(0, 10)
  };
}

export function mapAppointmentToFhir(appt: {
  id: string;
  patientId: string;
  providerId: string;
  startAt: Date;
  endAt: Date;
  status: AppointmentStatus;
  reason: string;
}) {
  return {
    resourceType: 'Appointment',
    id: appt.id,
    status: mapAppointmentStatusToFhir(appt.status),
    description: appt.reason,
    start: appt.startAt.toISOString(),
    end: appt.endAt.toISOString(),
    participant: [
      { actor: { reference: `Patient/${appt.patientId}` }, status: 'accepted' },
      { actor: { reference: `Practitioner/${appt.providerId}` }, status: 'accepted' }
    ]
  };
}

export function mapEncounterToFhir(enc: {
  id: string;
  patientId: string;
  providerId: string;
  status: EncounterStatus;
  chiefComplaint: string;
  startedAt: Date;
  endedAt: Date | null;
}) {
  return {
    resourceType: 'Encounter',
    id: enc.id,
    status: mapEncounterStatusToFhir(enc.status),
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    subject: { reference: `Patient/${enc.patientId}` },
    participant: [{ individual: { reference: `Practitioner/${enc.providerId}` } }],
    period: {
      start: enc.startedAt.toISOString(),
      ...(enc.endedAt ? { end: enc.endedAt.toISOString() } : {})
    },
    reasonCode: [{ text: enc.chiefComplaint }]
  };
}

export function mapLabResultToFhirObservation(result: {
  id: string;
  patientId: string;
  resultValue: string;
  unit: string;
  publishedAt: Date | null;
  reportedAt: Date;
  labOrder: {
    encounterId: string;
    labTest: { code: string; name: string; referenceRange: string };
  };
}) {
  if (!result.publishedAt) {
    throw new ConflictError('Unpublished lab results cannot be exported to FHIR', 'UNPUBLISHED_LAB_RESULT');
  }

  const numericValue = Number(result.resultValue);
  return {
    resourceType: 'Observation',
    id: result.id,
    status: 'final',
    code: {
      coding: [{ system: 'urn:medicore:synthetic:lab', code: result.labOrder.labTest.code, display: result.labOrder.labTest.name }]
    },
    subject: { reference: `Patient/${result.patientId}` },
    encounter: { reference: `Encounter/${result.labOrder.encounterId}` },
    effectiveDateTime: result.reportedAt.toISOString(),
    issued: result.publishedAt.toISOString(),
    ...(Number.isFinite(numericValue)
      ? { valueQuantity: { value: numericValue, unit: result.unit } }
      : { valueString: `${result.resultValue} ${result.unit}` }),
    referenceRange: [{ text: `${result.labOrder.labTest.referenceRange} ${result.unit}` }]
  };
}
