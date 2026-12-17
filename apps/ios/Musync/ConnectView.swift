import SwiftUI

struct ConnectView: View {
    @Environment(Connection.self) private var connection
    @State private var address = ""
    @State private var found: [URL]?
    @State private var isFinding = false
    @State private var isConnecting = false
    @State private var isScanning = false
    @State private var problem = ""
    @FocusState private var isTyping: Bool

    var body: some View {
        ScrollViewReader { scroll in ScrollView {
            VStack(spacing: 16) {
                Image("Logo").resizable().frame(width: 76, height: 76).clipShape(.rect(cornerRadius: 22)).accessibilityHidden(true)
                Text("Connect to Musync").font(.title.bold()).padding(.top, 8)
                Text("On your computer, open Musync and go to Settings, then Connect a phone. Scan the code it shows.")
                    .foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.bottom, 8)

                Button { problem = ""; isScanning = true } label: { Label("Scan code", systemImage: "qrcode.viewfinder").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).foregroundStyle(.black)
                Button { Task { await find() } } label: {
                    HStack { if isFinding { ProgressView().controlSize(.small) } else { Image(systemName: "wifi") }; Text(isFinding ? "Looking…" : "Find on my Wi-Fi") }.frame(maxWidth: .infinity)
                }.buttonStyle(.bordered).disabled(isFinding)

                if let found {
                    if found.isEmpty { Text("No Musync was found. Check that this device is on your Wi-Fi and Local Network is on for Musync in Settings.").font(.footnote).foregroundStyle(.secondary) }
                    ForEach(found, id: \.self) { url in
                        Button { connect(ServerLink(url.absoluteString)) } label: {
                            HStack { Label(url.host() ?? "", systemImage: "externaldrive"); Spacer(); Image(systemName: "chevron.right").font(.footnote) }.padding(15).background(Color.card, in: .rect(cornerRadius: 12))
                        }.buttonStyle(.plain)
                    }
                }

                HStack {
                    TextField("Server address", text: $address, prompt: Text(verbatim: "192.168.1.20:3737"))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.go).onSubmit(connectTyped).focused($isTyping)
                        .padding(14).background(Color.card, in: .rect(cornerRadius: 12))
                    Button("Connect", action: connectTyped).buttonStyle(.bordered).disabled(address.isEmpty)
                }.padding(.top, 12).id("address")

                if isConnecting { ProgressView("Connecting…") }
                if !problem.isEmpty { Text(problem).foregroundStyle(Color(red: 1, green: 0.6, blue: 0.5)).multilineTextAlignment(.center) }
            }
            .controlSize(.large).disabled(isConnecting).padding(24).padding(.top, 48).frame(maxWidth: 460)
        }
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: isTyping) { _, typing in
            // Wait for the keyboard, then lift the address above it.
            if typing { Task { try? await Task.sleep(for: .seconds(0.4)); withAnimation { scroll.scrollTo("address", anchor: .center) } } }
        }
        }
        .sheet(isPresented: $isScanning) { ScannerSheet { link in isScanning = false; connect(link) } }
    }

    private func find() async {
        isFinding = true
        found = await Finder.findServers()
        isFinding = false
    }

    private func connectTyped() { connect(ServerLink(address)) }

    private func connect(_ link: ServerLink?) {
        guard let link else { problem = "That address is not right. It should look like 192.168.1.20:3737."; return }
        problem = ""
        isConnecting = true
        Task {
            do { try await connection.connect(to: link) } catch { problem = error.localizedDescription }
            isConnecting = false
        }
    }
}

struct UnreachableView: View {
    @Environment(Connection.self) private var connection

    var body: some View {
        ContentUnavailableView {
            Label("Musync can’t be reached", systemImage: "wifi.exclamationmark")
        } description: {
            Text("At home, check your Wi-Fi and that your NAS is on. Away from home, turn on Tailscale.")
        } actions: {
            Button("Try again") { Task { await connection.open() } }.buttonStyle(.borderedProminent).foregroundStyle(.black)
            Button("Server settings") { connection.showsServer = true }
        }
    }
}

/// The addresses of the connected server.
struct ServerView: View {
    @Environment(Connection.self) private var connection
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    @State private var problem = ""
    @State private var isAdding = false
    @State private var asksToForget = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ForEach(connection.server?.addresses ?? [], id: \.self) { url in
                        HStack { Text(url.absoluteString); Spacer(); if url == connection.current { Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityLabel("In use") } }
                            .swipeActions { if (connection.server?.addresses.count ?? 0) > 1 { Button("Remove", role: .destructive) { Task { await connection.remove(url) } } } }
                    }
                } header: { Text("Addresses") } footer: { Text("Musync uses whichever address works. Addresses that also work away from home are tried first.") }
                Section {
                    TextField("Another address", text: $address, prompt: Text(verbatim: "100.64.0.5:3737"))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button(isAdding ? "Checking…" : "Add address", action: add).disabled(address.isEmpty || isAdding)
                } footer: { Text(problem.isEmpty ? "Add your Tailscale address to listen away from home." : problem).foregroundStyle(problem.isEmpty ? Color.secondary : Color.red) }
                Section { Button("Disconnect this device", role: .destructive) { asksToForget = true } }
            }
            .navigationTitle("Server").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("Disconnect this device?", isPresented: $asksToForget, titleVisibility: .visible) {
                Button("Disconnect", role: .destructive) { Task { await connection.forget() } }
            } message: { Text("Your music and playlists stay on your server. You can connect again with a new code.") }
        }
    }

    private func add() {
        guard let link = ServerLink(address) else { problem = "That address is not right."; return }
        problem = ""
        isAdding = true
        Task {
            do { try await connection.add(link); address = "" } catch { problem = error.localizedDescription }
            isAdding = false
        }
    }
}
