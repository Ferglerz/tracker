import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Timeline Entry & Provider (iOS 17+ AppIntentConfiguration)

struct HabitWidgetEntry: TimelineEntry {
    let date: Date
    let habits: [Habit]
    let selectedHabitIds: [String]
    let errorMessage: String?
}

struct ConfigurableHabitTimelineProvider: AppIntentTimelineProvider {
    typealias Entry = HabitWidgetEntry
    typealias Intent = SelectHabitsIntent

    private static var sampleHabits: [Habit] {
        [
            Habit(id: "sample-1", name: "Drink Water", type: .quantity, unit: "oz", goal: 64, bgColor: "#3880f4", icon: "water", quantity: 32, history: [:], listOrder: 1, widgets: nil),
            Habit(id: "sample-2", name: "Read", type: .checkbox, unit: nil, goal: 1, bgColor: "#ff9933", icon: "book", quantity: 1, history: [:], listOrder: 2, widgets: nil)
        ]
    }

    func placeholder(in context: Context) -> HabitWidgetEntry {
        HabitWidgetEntry(date: Date(), habits: Self.sampleHabits, selectedHabitIds: [], errorMessage: nil)
    }

    func snapshot(for configuration: SelectHabitsIntent, in context: Context) async -> HabitWidgetEntry {
        let selectedIds = configuration.habits?.map(\.id) ?? []
        do {
            let habits = try IonicStorageManager.shared.loadHabits()
            return HabitWidgetEntry(
                date: Date(),
                habits: habits.isEmpty && context.isPreview ? Self.sampleHabits : habits,
                selectedHabitIds: selectedIds,
                errorMessage: nil
            )
        } catch {
            return HabitWidgetEntry(
                date: Date(),
                habits: [],
                selectedHabitIds: selectedIds,
                errorMessage: "Unable to read habits"
            )
        }
    }

    func timeline(for configuration: SelectHabitsIntent, in context: Context) async -> Timeline<HabitWidgetEntry> {
        let selectedIds = configuration.habits?.map(\.id) ?? []
        let now = Date()

        do {
            let habits = try IonicStorageManager.shared.loadHabits()
            let calendar = Calendar.current
            let currentEntry = HabitWidgetEntry(
                date: now,
                habits: habits,
                selectedHabitIds: selectedIds,
                errorMessage: nil
            )

            // Emit a second entry at exact local midnight so SpringBoard flips
            // daily/weekly/monthly counts immediately without waiting on background reload.
            if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now),
               let nextMidnight = calendar.date(bySettingHour: 0, minute: 0, second: 0, of: tomorrow) {
                let midnightEntry = HabitWidgetEntry(
                    date: nextMidnight,
                    habits: habits,
                    selectedHabitIds: selectedIds,
                    errorMessage: nil
                )
                return Timeline(entries: [currentEntry, midnightEntry], policy: .after(nextMidnight))
            }

            return Timeline(entries: [currentEntry], policy: .after(now.addingTimeInterval(3600)))
        } catch {
            let errorEntry = HabitWidgetEntry(
                date: now,
                habits: [],
                selectedHabitIds: selectedIds,
                errorMessage: "Unable to load habits"
            )
            return Timeline(entries: [errorEntry], policy: .after(now.addingTimeInterval(60)))
        }
    }
}

// MARK: - Views

struct HabitWidgetView: View {
    let entry: HabitWidgetEntry
    @Environment(\.widgetFamily) private var family

    private var displayedHabits: [Habit] {
        resolveHabitsForWidget(
            allHabits: entry.habits,
            selectedIds: entry.selectedHabitIds,
            family: family
        )
    }

    /// Single widget-level URL for families that do not support per-item Links.
    private var widgetLevelURL: URL? {
        if entry.errorMessage != nil || displayedHabits.isEmpty {
            return URL(string: "tracker://widget-config")
        }
        if family == .systemSmall || family == .accessoryRectangular,
           let first = displayedHabits.first {
            return URL(string: "tracker://habit/\(first.id)")
        }
        return nil
    }

    var body: some View {
        Group {
            if let errorMessage = entry.errorMessage {
                VStack(spacing: 4) {
                    Image(systemName: "exclamationmark.triangle")
                        .font(.system(size: family == .accessoryRectangular ? 14 : 20))
                        .foregroundStyle(.secondary)
                    Text(errorMessage)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(8)
            } else if displayedHabits.isEmpty {
                VStack(spacing: 6) {
                    if family != .accessoryRectangular {
                        Image(systemName: "plus.square.dashed")
                            .font(.system(size: 22))
                            .foregroundStyle(.secondary)
                    }
                    Text(family == .accessoryRectangular ? "Open Tracker to add habits" : "Add habits or long-press → Edit Widget")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(8)
            } else if family == .accessoryRectangular {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(displayedHabits) { habit in
                        HabitRow(
                            habit: habit,
                            widgetFamily: family,
                            timelineDate: entry.date,
                            enableRowLink: false
                        )
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            } else {
                WidgetGridLayout(
                    habits: displayedHabits,
                    widgetFamily: family,
                    timelineDate: entry.date
                )
            }
        }
        .widgetURL(widgetLevelURL)
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

// MARK: - Widget Declarations

struct HabitLockWidget: Widget {
    let kind: String = "HabitLockWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: SelectHabitsIntent.self,
            provider: ConfigurableHabitTimelineProvider()
        ) { entry in
            HabitWidgetView(entry: entry)
        }
        .configurationDisplayName("Habits — Lock Screen")
        .description("Track up to 2 habits right from your Lock Screen. Long-press to edit.")
        .supportedFamilies([.accessoryRectangular])
        .contentMarginsDisabled()
    }
}

struct HabitHomeWidget: Widget {
    let kind: String = "HabitHomeWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: SelectHabitsIntent.self,
            provider: ConfigurableHabitTimelineProvider()
        ) { entry in
            HabitWidgetView(entry: entry)
        }
        .configurationDisplayName("Habits")
        .description("Track your daily, weekly, and monthly habits. Long-press and choose Edit Widget to pick habits.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

// MARK: - Previews

#Preview(as: .systemMedium) {
    HabitHomeWidget()
} timeline: {
    let sampleHabits = [
        Habit(id: "dummy1", name: "Drink Water", type: .quantity, unit: "oz", goal: 64, bgColor: "#3880f4", icon: "water", quantity: 32, history: [:], listOrder: 1, widgets: nil),
        Habit(id: "dummy2", name: "Read", type: .checkbox, unit: nil, goal: 1, bgColor: "#ff9933", icon: "book", quantity: 1, history: [:], listOrder: 2, widgets: nil)
    ]
    HabitWidgetEntry(date: .now, habits: sampleHabits, selectedHabitIds: [], errorMessage: nil)
}

#Preview(as: .accessoryRectangular) {
    HabitLockWidget()
} timeline: {
    let sampleHabits = [
        Habit(id: "dummy1", name: "Drink Water", type: .quantity, unit: "oz", goal: 64, bgColor: "#3880f4", icon: "water", quantity: 32, history: [:], listOrder: 1, widgets: nil)
    ]
    HabitWidgetEntry(date: .now, habits: sampleHabits, selectedHabitIds: [], errorMessage: nil)
}
