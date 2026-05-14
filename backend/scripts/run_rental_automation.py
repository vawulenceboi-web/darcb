from __future__ import annotations

try:
    from app.rental_automation import run_automation_cycle_once
except ModuleNotFoundError:  # backward compatibility when executed from repo root
    from backend.app.rental_automation import run_automation_cycle_once


def main() -> None:
    stats = run_automation_cycle_once()
    print('Rental automation cycle complete')
    for key in sorted(stats.keys()):
        print(f'- {key}: {stats[key]}')


if __name__ == '__main__':
    main()
