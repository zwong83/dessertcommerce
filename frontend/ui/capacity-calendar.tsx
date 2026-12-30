"use client";

import { useLoadingToast } from "@/ui/loading-toast";

import { DayButton, DayPicker, type DayButtonProps } from "@daypicker/react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useTransition } from "react";
import { formatCapacityDate } from "./capacity-month";
import { Icon } from "./icons";
import { Select } from "./select";
import { calendarDate, dateValue } from "./date-input";
import type { ReadResult } from "./standard-model";

type Calendar = ReadResult<"getCapacityCalendar">;
const months = Array.from({ length: 12 }, (_, index) =>
  new Date(2020, index, 1).toLocaleString("en-MY", { month: "long" }));
const Days = createContext<Calendar["days"]>([]);

function CapacityDay(props: DayButtonProps) {
  const day = useContext(Days).find(
    (item) => item.date === dateValue(props.day.date),
  );
  return (
    <DayButton
      {...props}
      aria-label={`${props["aria-label"]}. ${day ? (day.closed ? "Closed" : `${day.allocatedUnits} of ${day.maxUnits} units reserved`) : "No daily limit configured"}${day?.eventWindows.length ? `. ${day.eventWindows.length} event windows` : ""}`}
    >
      <span className="calendar-day-number">{props.day.date.getDate()}</span>
      {!props.modifiers.disabled && (
        <span className="calendar-day-summary">
          {day ? <span>{day.closed ? "Closed" : `${day.allocatedUnits} / ${day.maxUnits}`}</span>
            : <span className="calendar-unset">—</span>}
          {day && !day.closed && (
            <meter aria-hidden="true" max={day.maxUnits || 1}
              value={Math.min(day.allocatedUnits, day.maxUnits)} />
          )}
          {day && day.eventWindows.length > 0 && (
            <span className="calendar-events">{day.eventWindows.length} {day.eventWindows.length === 1 ? "event" : "events"}</span>
          )}
        </span>
      )}
    </DayButton>
  );
}

export function CapacityCalendar({
  calendar,
  from,
  to,
  selected,
  today,
}: {
  calendar: Calendar;
  from: string;
  to: string;
  selected: string;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useLoadingToast(pending, "Loading calendar…");
  const navigate = (query: Record<string, string>) =>
    startTransition(() =>
      router.push("/merchant/capacity?" + new URLSearchParams(query), {
        scroll: false,
      }),
    );
  const start = calendarDate(from);
  const year = start.getFullYear();
  const monthIndex = start.getMonth();
  const firstYear = Math.max(1000, Math.min(year - 10, 9979));
  function changeMonth(nextYear: number, index: number) {
    const firstDay = new Date(nextYear, index, 1, 12);
    if (firstDay.getFullYear() < 1000 || firstDay.getFullYear() > 9999) return;
    navigate({ month: dateValue(firstDay).slice(0, 7) });
  }
  return (
    <section className="surface production-calendar" aria-label="Monthly production calendar" aria-busy={pending}>
      <div className="calendar-toolbar">
        <div className="calendar-period">
          <label>Month
            <Select value={String(monthIndex)} disabled={pending}
              onChange={e => changeMonth(year, Number(e.target.value))}>
              {months.map((month, i) => <option key={month} value={String(i)}>{month}</option>)}
            </Select>
          </label>
          <label>Year
            <Select value={String(year)} disabled={pending}
              onChange={e => changeMonth(Number(e.target.value), monthIndex)}>
              {Array.from({ length: 21 }, (_, i) => <option key={firstYear + i} value={String(firstYear + i)}>{firstYear + i}</option>)}
            </Select>
          </label>
        </div>
        <div className="calendar-navigation" role="group" aria-label="Calendar navigation">
          <button type="button" className="button-quiet" aria-label="Previous month" title="Previous month"
            disabled={pending || from === "1000-01-01"} onClick={() => changeMonth(year, monthIndex - 1)}>
            <Icon name="chevronRight" size={18} />
          </button>
          <button type="button" className="button-secondary" disabled={pending}
            onClick={() => navigate({ date: today })}><Icon name="calendar" size={17} /> Today</button>
          <button type="button" className="button-quiet" aria-label="Next month" title="Next month"
            disabled={pending || from === "9999-12-01"} onClick={() => changeMonth(year, monthIndex + 1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
      </div>
      <Days.Provider value={calendar.days}>
        <DayPicker
          mode="single"
          required
          month={start}
          hideNavigation
          selected={calendarDate(selected)}
          today={calendarDate(today)}
          onMonthChange={date => changeMonth(date.getFullYear(), date.getMonth())}
          onSelect={date => navigate({ date: dateValue(date) })}
          disabled={pending ? true : [{ before: start }, { after: calendarDate(to) }]}
          showOutsideDays
          weekStartsOn={1}
          components={{ DayButton: CapacityDay }}
        />
      </Days.Provider>
      <div className="calendar-caption">
        <span>Reserved units / daily limit</span>
        <span>— No daily limit set</span>
        <span role="status">Selected day (MYT) <strong>{formatCapacityDate(selected)}</strong></span>
      </div>
    </section>
  );
}
