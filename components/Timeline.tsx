import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import type { TripEvent } from '../types';

interface TimelineProps {
  trips: TripEvent[];
}

const formatDateHeader = (date: Date): string => {
  return new Intl.DateTimeFormat('cs-CZ', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
};

const Tooltip: React.FC<{ trip: TripEvent }> = ({ trip }) => {
    const tooltipRef = useRef<HTMLDivElement>(null);
    const [style, setStyle] = useState<React.CSSProperties>({});

    useEffect(() => {
        const tooltipEl = tooltipRef.current;
        const barEl = tooltipEl?.parentElement;

        if (tooltipEl && barEl) {
            const barRect = barEl.getBoundingClientRect();
            const tooltipRect = tooltipEl.getBoundingClientRect();
            
            const newStyle: React.CSSProperties = {};

            // Vertical positioning: Default above, switch to below if no space
            let top = -tooltipRect.height - 8;
            if (barRect.top - tooltipRect.height < 0) {
                top = barRect.height + 8;
            }
            newStyle.top = `${top}px`;

            // Horizontal positioning: Center on bar, but stay within viewport
            const scrollContainer = barEl.closest('.overflow-auto');
            if (!scrollContainer) return;

            const scrollRect = scrollContainer.getBoundingClientRect();
            let left = (barRect.width - tooltipRect.width) / 2;
            
            const sidebarWidth = 256; // w-64 is 16rem
            const effectiveLeftBoundary = scrollRect.left < sidebarWidth ? scrollRect.left + sidebarWidth : scrollRect.left;

            const tooltipAbsoluteLeft = barRect.left + left;
            const tooltipAbsoluteRight = tooltipAbsoluteLeft + tooltipRect.width;

            if (tooltipAbsoluteLeft < effectiveLeftBoundary) {
                left = effectiveLeftBoundary - barRect.left;
            }
            if (tooltipAbsoluteRight > scrollRect.right) {
                left = scrollRect.right - barRect.left - tooltipRect.width - 8; // 8px padding
            }
            newStyle.left = `${left}px`;

            setStyle(newStyle);
        }
    }, [trip]);


    return (
        <div 
            ref={tooltipRef}
            className="absolute z-30 w-64 p-3 bg-gray-900 text-white text-sm rounded-lg shadow-lg border border-gray-700 pointer-events-none"
            style={style}
        >
            <h4 className="font-bold text-base text-blue-400">{trip.from} → {trip.to}</h4>
            <p><strong>Řidič:</strong> {trip.driver}</p>
            <p><strong>Dopravce:</strong> {trip.carrier}</p>
            <p><strong>Vzdálenost:</strong> {trip.km} km</p>
            <p><strong>Začátek:</strong> {new Date(trip.startDate).toLocaleString('cs-CZ')}</p>
            <p><strong>Konec:</strong> {new Date(trip.endDate).toLocaleString('cs-CZ')}</p>
        </div>
    );
};


export const Timeline: React.FC<TimelineProps> = ({ trips }) => {
  const [activeTrip, setActiveTrip] = useState<TripEvent | null>(null);
  const timelineGridRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const headerScrollRef = useRef<HTMLDivElement>(null);

  const dragInfo = useRef({
    isDragging: false,
    startX: 0,
    scrollLeft: 0,
  });

  const { timelineStart, timelineEnd, totalDuration, days } = useMemo(() => {
    if (trips.length === 0) {
      const now = new Date();
      return { timelineStart: now, timelineEnd: now, totalDuration: 0, days: [] };
    }
    const startTimes = trips.map(t => t.startDate.getTime());
    const endTimes = trips.map(t => t.endDate.getTime());
    
    const minDate = new Date(Math.min(...startTimes));
    const maxDate = new Date(Math.max(...endTimes));

    const start = new Date(minDate);
    start.setHours(0, 0, 0, 0);

    const end = new Date(maxDate);
    end.setHours(23, 59, 59, 999);
    
    const duration = end.getTime() - start.getTime();

    const dayList: Date[] = [];
    let currentDay = new Date(start);
    while (currentDay <= end) {
        dayList.push(new Date(currentDay));
        currentDay.setDate(currentDay.getDate() + 1);
    }

    return { timelineStart: start, timelineEnd: end, totalDuration: duration, days: dayList };
  }, [trips]);

  const [currentTimePosition, setCurrentTimePosition] = useState<number | null>(null);

    useEffect(() => {
        const updateCurrentTime = () => {
            const now = new Date();
            if (now >= timelineStart && now <= timelineEnd) {
                const pos = ((now.getTime() - timelineStart.getTime()) / totalDuration) * 100;
                setCurrentTimePosition(pos);
            } else {
                setCurrentTimePosition(null);
            }
        };

        updateCurrentTime();
        const interval = setInterval(updateCurrentTime, 60000); // Update every minute
        return () => clearInterval(interval);
    }, [timelineStart, timelineEnd, totalDuration]);

    const handleMouseMove = useCallback((e: MouseEvent) => {
        if (!dragInfo.current.isDragging) return;
        
        e.preventDefault();
        const el = scrollContainerRef.current;
        if (!el) return;

        const x = e.pageX - el.offsetLeft;
        const walk = (x - dragInfo.current.startX) * 1.5; // Multiplier for faster scrolling
        el.scrollLeft = dragInfo.current.scrollLeft - walk;
    }, []);

    const handleMouseUp = useCallback(() => {
        if (!dragInfo.current.isDragging) return;
        dragInfo.current.isDragging = false;

        const el = scrollContainerRef.current;
        if (el) {
            el.style.cursor = 'grab';
            el.style.removeProperty('user-select');
        }

        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
    }, [handleMouseMove]);

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-no-drag]')) {
            return;
        }

        const el = scrollContainerRef.current;
        if (!el) return;
    
        dragInfo.current = {
          isDragging: true,
          startX: e.pageX - el.offsetLeft,
          scrollLeft: el.scrollLeft,
        };
        el.style.cursor = 'grabbing';
        el.style.userSelect = 'none';
    
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
    };
  
    useEffect(() => {
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }, [handleMouseMove, handleMouseUp]);

  const handleSidebarClick = (trip: TripEvent) => {
    if (!timelineGridRef.current || !scrollContainerRef.current || totalDuration === 0) return;

    const timelinePixelWidth = timelineGridRef.current.offsetWidth;
    const startOffset = trip.startDate.getTime() - timelineStart.getTime();
    const scrollPosition = (startOffset / totalDuration) * timelinePixelWidth;

    scrollContainerRef.current.scrollTo({
        left: scrollPosition,
        behavior: 'smooth',
    });
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (headerScrollRef.current) {
      headerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  if (trips.length === 0) {
    return null;
  }

  const hours = Array.from({length: 12}, (_, i) => i * 2);

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700">
      {/* Sticky Header */}
      <div className="sticky top-0 bg-gray-800 z-20 flex border-b-2 border-gray-600">
        <div className="w-64 flex-shrink-0 bg-gray-800 sticky left-0 z-10">
          {/* Top-left corner spacer */}
        </div>
        <div ref={headerScrollRef} className="flex-1 overflow-x-hidden">
          <div style={{ minWidth: `${days.length * 300}px` }}>
            {/* Day Headers */}
            <div className="flex">
              {days.map((day, index) => (
                <div key={index} className="flex-1 border-l border-gray-600 text-center py-1">
                  <span className="text-sm font-semibold text-gray-300">{formatDateHeader(day)}</span>
                </div>
              ))}
            </div>
            {/* Hour Headers */}
            <div className="flex relative">
              {days.map((day, dayIndex) => (
                <div key={dayIndex} className="flex-1 flex relative border-l border-gray-600">
                  {hours.map(hour => (
                    <div key={hour} className="flex-1 text-center py-1 text-xs text-gray-400 border-r border-gray-700/50">
                      {String(hour).padStart(2, '0')}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollContainerRef}
        className="overflow-auto cursor-grab"
        style={{ maxHeight: '75vh' }}
        onMouseDown={handleMouseDown}
        onScroll={handleScroll}
      >
        <div className="relative" style={{ minWidth: `${days.length * 300}px` }} ref={timelineGridRef}>
          {/* Background Grid */}
          <div className="absolute inset-0 flex">
            {days.map((_, dayIndex) => (
              <div key={dayIndex} className="flex-1 grid grid-cols-12 border-l border-gray-600">
                {hours.map((_, hourIndex) => (
                  <div key={hourIndex} className="h-full border-r border-gray-700/50"></div>
                ))}
              </div>
            ))}
          </div>

          {/* Current Time Indicator */}
          {currentTimePosition !== null && (
            <div className="absolute top-0 bottom-0 z-10" style={{ left: `${currentTimePosition}%` }}>
              <div className="relative h-full">
                <div className="w-0.5 h-full bg-red-500"></div>
                <div className="absolute -top-5 -translate-x-1/2 text-xs bg-red-500 text-white px-1.5 py-0.5 rounded-full">
                  Nyní
                </div>
              </div>
            </div>
          )}

          {/* Trips List */}
          <div className="relative">
            {trips.map((trip) => {
              const startOffset = trip.startDate.getTime() - timelineStart.getTime();
              const duration = trip.endDate.getTime() - trip.startDate.getTime();
              const left = totalDuration > 0 ? (startOffset / totalDuration) * 100 : 0;
              const width = totalDuration > 0 ? (duration / totalDuration) * 100 : 0;
              const sidebarWidthRem = 16;

              return (
                <div key={trip.id} className="flex items-center h-12">
                  {/* Trip Info Panel (Sticky Sidebar) */}
                  <div
                    className="w-64 pr-4 text-left text-sm flex-shrink-0 bg-gray-800 sticky left-0 z-10 h-full flex flex-col justify-center cursor-pointer hover:bg-gray-700 transition-colors duration-200"
                    onClick={() => handleSidebarClick(trip)}
                    data-no-drag
                  >
                    <p className="font-bold text-white truncate" title={`${trip.from} → ${trip.to}`}>{trip.from} → {trip.to}</p>
                    <p className="text-xs text-gray-400">{trip.driver} | {trip.km} km</p>
                  </div>

                  {/* Timeline Bar Container */}
                  <div className="flex-1 h-full relative" style={{ marginLeft: `-${sidebarWidthRem}rem`, paddingLeft: `${sidebarWidthRem}rem` }}>
                    <div
                      className="group absolute h-8 top-2 rounded-md bg-blue-600/80 border border-blue-500 hover:bg-blue-500 transition-all duration-200 cursor-pointer flex items-center px-2"
                      style={{
                        left: `calc(${left}% + ${sidebarWidthRem}rem)`,
                        width: `calc(${width}%)`,
                        minWidth: '4px',
                      }}
                      onMouseEnter={() => setActiveTrip(trip)}
                      onMouseLeave={() => setActiveTrip(null)}
                    >
                      <span className="text-xs text-white truncate overflow-hidden">
                        {trip.from} → {trip.to}
                      </span>
                      {activeTrip?.id === trip.id && <Tooltip trip={activeTrip} />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
