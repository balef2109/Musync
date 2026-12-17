import SwiftUI

@main
struct MusyncApp: App {
    @State private var connection = Connection()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(connection)
                .preferredColorScheme(.dark)
                .tint(.musync)
                .task { await connection.open() }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { Task { await connection.recheck() } }
                }
        }
    }
}

struct RootView: View {
    @Environment(Connection.self) private var connection

    var body: some View {
        @Bindable var connection = connection
        ZStack {
            Color.background.ignoresSafeArea()
            switch connection.screen {
            case .connect: ConnectView()
            case .unreachable: UnreachableView()
            case .opening, .open:
                // The page is on screen while it opens. iOS pauses a hidden page, and saving the sign-in would then wait for it.
                // The iPad layout has no room of its own for the clock and battery, so keep the page below them.
                PlayerView(player: connection.player).ignoresSafeArea(edges: UIDevice.current.userInterfaceIdiom == .pad ? [.horizontal, .bottom] : .all)
                if connection.screen == .opening {
                    Color.background.ignoresSafeArea()
                    ProgressView("Opening Musync…").foregroundStyle(.secondary)
                }
            }
        }
        .sheet(isPresented: $connection.showsServer) { ServerView() }
    }
}

extension Color {
    static let musync = Color(red: 0.94, green: 0.50, blue: 0.33)
    static let background = Color(red: 0.063, green: 0.063, blue: 0.063)
    static let card = Color(red: 0.13, green: 0.122, blue: 0.114)
}
