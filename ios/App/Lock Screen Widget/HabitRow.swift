import SwiftUI
import WidgetKit

struct HabitRow: View {
    let habit: Habit
    let widgetFamily: WidgetFamily
    /// Timeline entry date; history keys use the device's local calendar day.
    let timelineDate: Date
    /// When true (Medium/Large widgets), wraps only the label in a deep Link while keeping buttons interactive.
    var enableRowLink: Bool = false

    @Environment(\.widgetRenderingMode) private var renderingMode

    private var habitColor: Color {
        Color(hex: habit.bgColor) ?? .blue
    }

    private var periodValue: Double {
        IonicStorageManager.periodQuantity(for: habit, on: timelineDate)
    }

    private var formattedValue: String {
        guard habit.type == .quantity else { return "" }
        if periodValue.truncatingRemainder(dividingBy: 1) == 0 {
            return "\(Int(periodValue))"
        }
        return String(format: "%g", periodValue)
    }

    private var valueWidth: CGFloat {
        switch formattedValue.count {
        case 4...: return 35
        case 3: return 29
        case 2: return 22
        case 1: return 17
        default: return 24
        }
    }

    private var controlIconSize: CGFloat {
        renderingMode == .vibrant ? 22 : 20
    }

    private var labelView: some View {
        Text(habit.name)
            .font(.system(size: habit.type == .quantity ? 14 : 15))
            .fontWeight(renderingMode == .vibrant ? .bold : .medium)
            .lineLimit(widgetFamily == .accessoryRectangular ? 1 : 2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var habitLabel: some View {
        if enableRowLink, let url = URL(string: "tracker://habit/\(habit.id)") {
            Link(destination: url) {
                labelView
            }
        } else {
            labelView
        }
    }

    var body: some View {
        HStack(spacing: 8) {
            habitLabel

            if habit.type == .quantity {
                HStack(spacing: 2) {
                    Button(intent: UpdateQuantityIntent(habitId: habit.id, increment: false)) {
                        Image(systemName: "minus.square.fill")
                            .font(.system(size: controlIconSize))
                            .foregroundColor(habitColor)
                            .widgetAccentable()
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)

                    Text(formattedValue)
                        .font(.system(size: 14))
                        .fontWeight(renderingMode == .vibrant ? .heavy : .medium)
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                        .allowsTightening(true)
                        .kerning(formattedValue.count >= 4 ? -1 : 0)
                        .frame(minWidth: valueWidth, alignment: .center)

                    Button(intent: UpdateQuantityIntent(habitId: habit.id, increment: true)) {
                        Image(systemName: "plus.square.fill")
                            .font(.system(size: controlIconSize))
                            .foregroundColor(habitColor)
                            .widgetAccentable()
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            } else {
                Button(intent: ToggleHabitIntent(habitId: habit.id)) {
                    Image(systemName: periodValue > 0 ? "checkmark.square.fill" : "square")
                        .font(.system(size: controlIconSize))
                        .foregroundColor(habitColor)
                        .widgetAccentable()
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity)
    }
}
