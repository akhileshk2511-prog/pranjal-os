// Source of /embed/form.js: a dependency free snippet that renders a lead form into the host page (no iframe)
// and posts JSON to /api/v1/forms/{formKey}. Usage on any allowed website:
//   <div id="pranjal-form"></div>
//   <script src="https://YOUR-CRM/embed/form.js" data-form-key="fk_..." data-target="#pranjal-form" async></script>
// Optional attributes: data-title, data-button, data-success.
export const EMBED_SCRIPT = String.raw`(function () {
  'use strict';
  var CSS = '.ppf{font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2933;max-width:420px;display:grid;gap:10px}' +
    '.ppf h3{margin:0 0 4px;font-size:18px}.ppf label{display:grid;gap:4px;font-size:13px;font-weight:600}' +
    '.ppf input,.ppf textarea{font:inherit;padding:9px 10px;border:1px solid #cbd2d9;border-radius:6px;min-height:40px}' +
    '.ppf .ppf-consent{display:flex;gap:8px;align-items:flex-start;font-weight:400}.ppf .ppf-consent input{min-height:auto;margin-top:3px}' +
    '.ppf button{font:inherit;font-weight:600;background:#015DA1;color:#fff;border:0;border-radius:6px;min-height:44px;cursor:pointer}' +
    '.ppf button[disabled]{opacity:.6}.ppf .ppf-err{color:#b42318;font-size:12px;font-weight:400}.ppf .ppf-msg{font-size:14px}' +
    '.ppf .ppf-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}';
  var UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    for (var k in attrs) { if (attrs[k] != null) n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function field(id, label, input) {
    return el('label', { 'for': id }, [label, input, el('span', { 'class': 'ppf-err', 'data-err': input.name, role: 'alert' })]);
  }

  function mount(script) {
    if (script.getAttribute('data-ppf-mounted')) return;
    script.setAttribute('data-ppf-mounted', '1');
    var key = script.getAttribute('data-form-key');
    if (!key) return;
    var base = new URL(script.src, location.href).origin;
    var sel = script.getAttribute('data-target');
    var host = sel ? document.querySelector(sel) : null;
    if (!host) { host = document.createElement('div'); script.parentNode.insertBefore(host, script); }
    if (!document.getElementById('ppf-style')) document.head.appendChild(el('style', { id: 'ppf-style' }, [CSS]));

    var uid = 'ppf-' + key.slice(-6);
    var form = el('form', { 'class': 'ppf', novalidate: '', 'data-testid': 'pranjal-embed-form' }, [
      el('h3', {}, [script.getAttribute('data-title') || 'Tell us what you are looking for']),
      field(uid + '-name', 'Name', el('input', { id: uid + '-name', name: 'name', autocomplete: 'name', required: '' })),
      field(uid + '-phone', 'Mobile number', el('input', { id: uid + '-phone', name: 'phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: '' })),
      field(uid + '-email', 'Email (optional)', el('input', { id: uid + '-email', name: 'email', type: 'email', autocomplete: 'email' })),
      field(uid + '-message', 'Message (optional)', el('textarea', { id: uid + '-message', name: 'message', rows: '3' })),
      el('div', { 'class': 'ppf-hp', 'aria-hidden': 'true' }, [el('input', { name: 'company_website', tabindex: '-1', autocomplete: 'off' })]),
      el('label', { 'class': 'ppf-consent' }, [el('input', { type: 'checkbox', name: 'consent' }), 'I agree to be contacted about this enquiry by call, WhatsApp, SMS or email.']),
      el('span', { 'class': 'ppf-err', 'data-err': 'consent', role: 'alert' }),
      el('button', { type: 'submit' }, [script.getAttribute('data-button') || 'Send enquiry']),
      el('p', { 'class': 'ppf-msg', 'aria-live': 'polite' }),
    ]);
    host.appendChild(form);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button');
      var msg = form.querySelector('.ppf-msg');
      Array.prototype.forEach.call(form.querySelectorAll('[data-err]'), function (n) { n.textContent = ''; });
      var params = new URLSearchParams(location.search);
      var body = {
        name: form.elements.name.value,
        phone: form.elements.phone.value,
        email: form.elements.email.value,
        message: form.elements.message.value || undefined,
        consent: form.elements.consent.checked,
        company_website: form.elements.company_website.value || undefined,
        page_url: location.href.slice(0, 2000),
        referrer: document.referrer || undefined,
      };
      UTM.forEach(function (k) { var v = params.get(k); if (v) body[k] = v; });
      btn.disabled = true;
      msg.textContent = 'Sending...';
      fetch(base + '/api/v1/forms/' + encodeURIComponent(key), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit',
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (res.ok) {
            form.reset();
            msg.textContent = script.getAttribute('data-success') || res.j.message || 'Thank you. We will call you shortly.';
            form.setAttribute('data-state', 'sent');
            return;
          }
          var err = res.j && res.j.error ? res.j.error : { message: 'Something went wrong. Please try again.' };
          var fields = err.fields || {};
          for (var f in fields) { var n = form.querySelector('[data-err="' + f + '"]'); if (n) n.textContent = fields[f]; }
          msg.textContent = err.message;
        })
        .catch(function () { btn.disabled = false; msg.textContent = 'Could not send. Please check your connection and try again.'; });
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('script[data-form-key]'), mount);
})();
`;
