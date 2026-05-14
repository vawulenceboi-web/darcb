from __future__ import annotations

from sqlalchemy import Engine, inspect, text


def ensure_runtime_schema(engine: Engine) -> None:
    with engine.begin() as connection:
        inspector = inspect(connection)
        table_names = set(inspector.get_table_names())

        if 'student_registrations' in table_names:
            registration_columns = {
                column['name']
                for column in inspector.get_columns('student_registrations')
            }

            if 'kyc_provider' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_provider VARCHAR(80)'))
            if 'kyc_session_id' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_session_id VARCHAR(140)'))
            if 'kyc_reference' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_reference VARCHAR(140)'))
            if 'kyc_status' not in registration_columns:
                connection.execute(
                    text("ALTER TABLE student_registrations ADD COLUMN kyc_status VARCHAR(40) NOT NULL DEFAULT 'not_started'")
                )
            if 'kyc_verification_url' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_verification_url TEXT'))
            if 'kyc_last_error' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_last_error TEXT'))
            if 'kyc_verified_at' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_verified_at TIMESTAMPTZ'))
            if 'kyc_payload_json' not in registration_columns:
                connection.execute(text('ALTER TABLE student_registrations ADD COLUMN kyc_payload_json TEXT'))
