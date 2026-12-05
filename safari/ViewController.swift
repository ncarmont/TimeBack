import UIKit
import WebKit

final class ViewController: UIViewController {
    @IBOutlet var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        if let guide = Bundle.main.url(forResource: "Main", withExtension: "html"),
           let resources = Bundle.main.resourceURL {
            webView.loadFileURL(guide, allowingReadAccessTo: resources)
        }
    }
}
