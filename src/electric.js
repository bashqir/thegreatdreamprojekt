import * as THREE from 'three';

// Материалы только активного оружия. Витрины и лут сохраняют авторские текстуры.
const panel=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
const tube=new THREE.ShaderMaterial({
  uniforms:{clock:{value:0}, charge:{value:0}, mode:{value:0}, cool:{value:0}},
  vertexShader:`
    varying vec3 v;
    void main(){
      v=vec3(position.x/.02907,(position.y-.07113)/.02199,(position.z+.24146)/.71984);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 v;
    uniform float clock,charge,mode,cool;
    void main(){
      vec3 p=floor(v*vec3(6.,6.,144.))/vec3(6.,6.,144.);
      float z=p.z*41., t=clock*6.;
      float flow=sin(z-t+2.*p.x)+.72*sin(1.7*z+t*1.35+2.*p.y)
                +.48*cos(z*.53-t*1.6+p.x-p.y);
      float k=floor(4.*smoothstep(-.8,1.,flow))/4.;
      vec3 base=mix(vec3(.015,.39,.87),vec3(.31,.045,.78),mode);
      vec3 hot=mix(vec3(.86,1.,1.),vec3(.055,.81,1.),mode);
      float head=pow(smoothstep(mix(.69,0.,mode),1.,charge),2.);
      float pulse=(1.-smoothstep(.025,.16,abs(p.z-head)))*smoothstep(0.,.16,charge);
      vec3 c=mix(base,hot,k)*(.68+.28*p.y+.6*charge-.39*cool);
      gl_FragColor=vec4(mix(c,vec3(1.),pulse),1.);
      #include <colorspace_fragment>
    }`
});
const at=new THREE.Vector3();
export function electricTick(obj,dt,g,cap,pulse,W) {
  if(g.id==='eshotgun'){
    const led=obj.getObjectByName('eshot_panel');
    led.material=panel;
    panel.color.setRGB(.012,.025+.63*g.loaded/cap,.055+.945*g.loaded/cap);
    return;
  }
  const mesh=obj.getObjectByName('rail_tube');
  mesh.material=tube;
  if(!g.reloading) obj.getObjectByName('rail_cell').visible=!!g.ammoMode;
  const u=tube.uniforms, q=pulse ? pulse.elapsed/pulse.duration : 0;
  u.clock.value+=dt*(1+q*1.8);
  u.mode.value=g.ammoMode || (g.installing && g.reloadT<.2*g.reloadDuration) ? 1 : 0;
  u.charge.value=q;
  u.cool.value=Math.max(0,g.cd);
  if(q && W.fx && !W.noFlash && pulse.elapsed>=(pulse.nextLight || 0)){
    pulse.nextLight=pulse.elapsed+.05;
    mesh.localToWorld(at.set(0,.1,-.2+.67*Math.pow(q,5)));
    W.fx.light(at,g.ammoMode ? 0x997aff : 0x65dfff,.22*q,1.35,.095);
  }
}
