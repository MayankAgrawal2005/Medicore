from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ValidationErrorItem(BaseModel):
    row_index: int
    record_id: Optional[str] = None
    reason: str


class ProcessingQualitySummary(BaseModel):
    total_received: int
    valid_count: int
    rejected_count: int
    duplicate_count: int
    missing_optional_counts: Dict[str, int] = Field(default_factory=dict)
    errors: List[ValidationErrorItem] = Field(default_factory=list)


class AppointmentProcessingReport(BaseModel):
    quality: ProcessingQualitySummary
    status_counts: Dict[str, int]
    department_counts: Dict[str, int]
    completion_rate: float
    cancellation_rate: float
    no_show_rate: float
    denominator_total: int
    wait_time_minutes_mean: Optional[float] = None
    wait_time_minutes_median: Optional[float] = None
    wait_time_valid_count: int = 0


class LabProcessingReport(BaseModel):
    quality: ProcessingQualitySummary
    status_counts: Dict[str, int]
    test_code_counts: Dict[str, int]
    abnormal_count: int
    turnaround_minutes_mean: Optional[float] = None
    turnaround_minutes_median: Optional[float] = None
    turnaround_valid_count: int = 0


class UtilizationProviderSummary(BaseModel):
    provider_id: str
    department: str
    booked_minutes: int
    available_minutes: int
    utilization_rate: float


class AppointmentUtilizationReport(BaseModel):
    reporting_start: Optional[str] = None
    reporting_end: Optional[str] = None
    counting_statuses: List[str]
    total_booked_minutes: int
    total_available_minutes: int
    overall_utilization_rate: float
    by_department: Dict[str, float]
    by_provider: List[UtilizationProviderSummary]


class WaitTimeReport(BaseModel):
    valid_observation_count: int
    excluded_missing_or_invalid_count: int
    mean_minutes: Optional[float] = None
    median_minutes: Optional[float] = None
    min_minutes: Optional[float] = None
    max_minutes: Optional[float] = None
    by_department_mean: Dict[str, float] = Field(default_factory=dict)


class LabTurnaroundReport(BaseModel):
    completed_order_count: int
    pending_order_count: int
    excluded_invalid_count: int
    mean_minutes: Optional[float] = None
    median_minutes: Optional[float] = None
    by_test_code_mean: Dict[str, float] = Field(default_factory=dict)


class PopulationSummaryReport(BaseModel):
    total_synthetic_patients: int
    age_groups: Dict[str, int]
    gender_counts: Dict[str, int]
    department_appointment_counts: Dict[str, int]
    total_appointments: int


class AnalyticsBatchRequest(BaseModel):
    records: List[Dict[str, Any]] = Field(default_factory=list)
    capacities: List[Dict[str, Any]] = Field(default_factory=list)
    reporting_start: Optional[str] = None
    reporting_end: Optional[str] = None
