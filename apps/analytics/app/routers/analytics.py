from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.config import get_settings
from app.middleware.auth import verify_internal_token
from app.schemas.clinical import (
    AnalyticsBatchRequest,
    AppointmentProcessingReport,
    AppointmentUtilizationReport,
    LabProcessingReport,
    LabTurnaroundReport,
    PopulationSummaryReport,
    WaitTimeReport,
)
from app.services.processing import (
    compute_appointment_utilization,
    compute_lab_turnaround,
    compute_population_summary,
    compute_wait_times,
    process_appointments,
    process_laboratory,
)

router = APIRouter(prefix="/api/v1", dependencies=[Depends(verify_internal_token)])


class RowsPayload(BaseModel):
    records: List[Dict[str, Any]] = Field(default_factory=list)


class PopulationPayload(BaseModel):
    patients: List[Dict[str, Any]] = Field(default_factory=list)
    appointments: List[Dict[str, Any]] = Field(default_factory=list)


def _enforce_bound(count: int) -> None:
    limit = get_settings().max_records_per_request
    if count > limit:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Batch exceeds maximum allowed records ({limit})",
        )


@router.post("/processing/appointments", response_model=AppointmentProcessingReport)
def process_appointments_endpoint(payload: RowsPayload) -> AppointmentProcessingReport:
    _enforce_bound(len(payload.records))
    return process_appointments(payload.records)


@router.post("/processing/laboratory", response_model=LabProcessingReport)
def process_laboratory_endpoint(payload: RowsPayload) -> LabProcessingReport:
    _enforce_bound(len(payload.records))
    return process_laboratory(payload.records)


@router.post("/analytics/appointment-utilization", response_model=AppointmentUtilizationReport)
def appointment_utilization_endpoint(
    payload: AnalyticsBatchRequest,
) -> AppointmentUtilizationReport:
    _enforce_bound(len(payload.records))
    return compute_appointment_utilization(
        payload.records,
        payload.capacities,
        payload.reporting_start,
        payload.reporting_end,
    )


@router.post("/analytics/wait-times", response_model=WaitTimeReport)
def wait_times_endpoint(payload: RowsPayload) -> WaitTimeReport:
    _enforce_bound(len(payload.records))
    return compute_wait_times(payload.records)


@router.post("/analytics/lab-turnaround", response_model=LabTurnaroundReport)
def lab_turnaround_endpoint(payload: RowsPayload) -> LabTurnaroundReport:
    _enforce_bound(len(payload.records))
    return compute_lab_turnaround(payload.records)


@router.post("/analytics/population-summary", response_model=PopulationSummaryReport)
def population_summary_endpoint(payload: PopulationPayload) -> PopulationSummaryReport:
    _enforce_bound(len(payload.patients) + len(payload.appointments))
    return compute_population_summary(payload.patients, payload.appointments)
