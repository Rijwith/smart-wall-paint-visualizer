export class Api {
  token = sessionStorage.getItem('wall-session') || '';

  session(token: string) {
    this.token = token;
    if (token) sessionStorage.setItem('wall-session', token);
    else sessionStorage.removeItem('wall-session');
  }

  async request<T = void>(path: string, method = 'GET', data?: unknown): Promise<T> {
    const headers = new Headers();
    if (this.token) headers.set('Authorization', 'Bearer ' + this.token);
    let body: BodyInit | undefined;
    if (data instanceof Blob) {
      headers.set('Content-Type', data.type);
      headers.set('X-Image-Ownership', 'confirmed');
      body = data;
    } else if (data !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(data);
    }
    const result = await fetch('/api' + path, {method, headers, body});
    const type = result.headers.get('Content-Type') || '';
    if (!result.ok) {
      const error = type.includes('json') ? (await result.json()).error : '';
      throw Object.assign(new Error(error || 'Request failed (' + result.status + ').'), {status: result.status});
    }
    if (result.status === 204 || result.headers.get('Content-Length') === '0') return undefined as T;
    return (type.includes('json') ? await result.json() : await result.blob()) as T;
  }
}
