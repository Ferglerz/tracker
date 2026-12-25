import SwiftUI
import WidgetKit

// Widget extension deployment target is iOS 17.2 because these widgets use
// AppIntentConfiguration, interactive AppIntent buttons, and iOS 17+ container APIs.
@main
struct HabitWidgetsBundle: WidgetBundle {
    var body: some Widget {
        HabitLockWidget()
        HabitHomeWidget()
    }
}
