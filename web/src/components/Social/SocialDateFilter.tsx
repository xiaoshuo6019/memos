import { Button } from "@usememos/ui";
import { useState } from "react";
import { CalendarCell } from "@/components/ActivityCalendar/CalendarCell";
import { useWeekdayLabels } from "@/components/ActivityCalendar/MonthCalendar";
import { useMonthDays } from "@/components/ActivityCalendar/monthDays";
import { MonthNavigator } from "@/components/StatisticsView/MonthNavigator";
import { useInstance } from "@/contexts/InstanceContext";
import { getCurrentMonth, getToday, parseLocalDate } from "@/lib/calendar-utils";

export default function SocialDateFilter({ selectedDate, onSelect }: { selectedDate?: string; onSelect: (date?: string) => void }) {
  const { generalSetting } = useInstance();
  const [month, setMonth] = useState(() => selectedDate?.slice(0, 7) ?? getCurrentMonth());
  const weekdays = useWeekdayLabels(generalSetting.weekStartDayOffset);
  const days = useMonthDays({ month, data: {}, weekStartDayOffset: generalSetting.weekStartDayOffset, today: getToday(), selectedDate });
  return (
    <div className="flex flex-col gap-4">
      <p className="mu-caption text-mu-text-secondary">按动态发布日期筛选</p>
      <div>
        <MonthNavigator visibleMonth={month} onMonthChange={setMonth} />
        <div className="social-calendar-grid mb-1" aria-hidden="true">
          {weekdays.map((label, index) => (
            <span key={index} className="flex h-5 items-center justify-center mu-caption-xs text-mu-text-secondary">
              {Array.from(label)[0]}
            </span>
          ))}
        </div>
        <div className="social-calendar-grid" role="group" aria-label="动态日期">
          {days.map((day) => (
            <CalendarCell
              key={day.date}
              day={day}
              maxCount={0}
              tooltipText={
                parseLocalDate(day.date)?.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) ?? day.date
              }
              onClick={(date) => onSelect(date === selectedDate ? undefined : date)}
            />
          ))}
        </div>
      </div>
      <p className="mu-body text-mu-text-secondary" aria-live="polite">
        {selectedDate ? `当前日期：${selectedDate}` : "显示全部日期的动态"}
      </p>
      <div className="flex gap-2">
        <Button
          variant="neutral"
          size="sm"
          onClick={() => {
            setMonth(getCurrentMonth());
            onSelect(getToday());
          }}
        >
          今天
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onSelect(undefined)}>
          全部日期
        </Button>
      </div>
    </div>
  );
}
